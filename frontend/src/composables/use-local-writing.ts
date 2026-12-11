import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { isAxiosError } from 'axios'
import { api, errorMessage, refreshCsrf } from '../lib/api'
import { prepareImageUpload } from '../lib/image-upload'
import { randomUuid } from '../lib/crypto'
import {
  announceDraftRevision,
  DRAFT_REVISION_EVENT,
  readDraftRevision,
} from '../lib/draft-autosave'
import {
  contentFromRemote,
  contentSignature,
  journalDraft,
  listLocalDrafts,
  registerLocalEditor,
  removeLocalDraft,
  saveLocalDraft,
  writingOwner,
  type LocalDraft,
  type WritingOwner,
} from '../lib/local-drafts'
import type { CreatePost, Draft, Post } from '../types'

export function useLocalWriting(read: () => { content: CreatePost; images: LocalDraft['images'] }) {
  const local = shallowRef<LocalDraft>()
  const storageError = ref('')
  const status = ref('')
  const online = ref(navigator.onLine)
  const remote = shallowRef<Draft | Post>()
  const conflict = ref(false)
  const uploadingPhotos = ref(false)
  const lastLocalSavedAt = ref<number>()
  const lastCloudSavedAt = computed(() => local.value?.cloudSavedAt)
  let owner: WritingOwner | undefined
  let session = 0
  let writes: Promise<void> = Promise.resolve()
  let hasWritten = false
  let capturedSignature = ''
  let checkingVersion: number | undefined
  const syncing = new Set<number>()
  let pendingVersionCheck = false
  function editSignature(value: LocalDraft): string {
    return JSON.stringify([
      contentSignature(value.content),
      value.photos.map((photo) => [photo.id, photo.caption]),
      value.photoOrder,
    ])
  }
  const photos = computed(() => local.value?.photos ?? [])
  function current(): LocalDraft {
    if (!local.value) throw new Error('草稿尚未准备好，请稍后重试。')
    return local.value
  }
  function requireOwner(): WritingOwner {
    if (!owner) throw new Error('浏览器未能启用本机草稿存储，请检查隐私或存储设置。')
    return owner
  }
  function assertSession(generation: number): LocalDraft {
    if (generation !== session || !local.value)
      throw new Error('原草稿已关闭，请在当前草稿中重新操作。')
    const credential = requireOwner(),
      active = writingOwner()
    if (active?.id !== credential.id || active.grant !== credential.grant)
      throw new Error('本机写作已退出，请重新登录。')
    return local.value
  }
  async function start(mode: LocalDraft['mode'], source?: Draft | Post): Promise<LocalDraft> {
    const generation = ++session
    pendingVersionCheck = false
    uploadingPhotos.value = false
    await writes.catch(() => {})
    if (generation !== session) throw new Error('草稿已关闭。')
    owner = writingOwner()
    hasWritten = false
    lastLocalSavedAt.value = undefined
    storageError.value = status.value = ''
    conflict.value = false
    remote.value = source
    const selected = source && 'localDraftId' in source ? source.localDraftId : undefined
    if (selected && owner) {
      const recovered = (await listLocalDrafts(owner.id)).find((item) => item.id === selected)
      if (generation !== session) throw new Error('草稿已关闭。')
      if (!recovered) throw new Error('本机草稿已不存在，请刷新草稿列表。')
      // 每个编辑会话独立持久化，两个标签页恢复同一份内容也不会相互覆盖。
      const fork = { ...recovered, id: randomUuid() }
      await saveLocalDraft(fork, owner)
      if (generation !== session) throw new Error('草稿已关闭。')
      local.value = fork
      let originalRetained = false
      try {
        await removeLocalDraft(recovered.id, owner)
      } catch {
        // 独立副本已经完整保存，旧副本清理失败不应阻断继续写作。
        originalRetained = true
      }
      if (generation !== session) throw new Error('草稿已关闭。')
      lastLocalSavedAt.value = Date.now()
      hasWritten = true
      remote.value = undefined
      status.value = originalRetained
        ? '已恢复本机未完成内容；原副本清理未完成，仍保留在草稿列表中。'
        : '已恢复本机未完成内容'
    } else {
      const { content, images } = read()
      local.value = {
        id: randomUuid(),
        ownerId: owner?.id ?? 0,
        mode,
        remoteId: source?.id,
        revision: source?.revision ?? 0,
        cloudSavedAt: source?.updatedAt,
        content,
        images,
        photos: [],
        baseline: contentSignature(content),
        updatedAt: Date.now(),
        dirty: false,
        photoOrder: images.map((image) => image.id),
      }
    }
    capturedSignature = editSignature(current())
    return current()
  }
  function capture(): LocalDraft {
    const previous = current()
    const { content, images } = read()
    const hasNewContent =
      !previous.remoteId &&
      Boolean(
        content.title ||
        content.body ||
        content.location ||
        content.linkUrl ||
        content.occurredOn ||
        content.timeLabel ||
        content.mediaIds.length,
      )
    const next = {
      ...previous,
      content,
      images,
      updatedAt: previous.updatedAt,
      dirty:
        contentSignature(content) !== previous.baseline ||
        previous.photos.length > 0 ||
        hasNewContent,
    }
    const signature = editSignature(next)
    if (signature !== capturedSignature) {
      next.updatedAt = Math.max(Date.now(), previous.updatedAt + 1)
      capturedSignature = signature
    }
    local.value = next
    return next
  }
  function queueSave(value: LocalDraft): Promise<void> {
    const credential = requireOwner()
    const generation = session
    hasWritten = true
    const queued = writes
      .catch(() => {})
      .then(async () => {
        await saveLocalDraft(value, credential)
        if (generation === session) lastLocalSavedAt.value = Date.now()
      })
    writes = queued
    return queued
  }
  function checkpoint(): void {
    if (!local.value || !owner) return
    const generation = session
    const value = capture()
    if (
      !value.dirty &&
      !value.pendingCreate &&
      !value.pendingPublish &&
      !value.remoteId &&
      !hasWritten
    )
      return
    try {
      journalDraft(value, owner)
      void queueSave(value)
        .then(() => {
          if (generation === session) storageError.value = ''
        })
        .catch((cause) => {
          if (generation === session) storageError.value = errorMessage(cause)
        })
    } catch (cause) {
      storageError.value = errorMessage(cause)
    }
  }
  async function flush(): Promise<void> {
    if (!local.value) return
    const generation = session
    const value = capture()
    if (
      !value.dirty &&
      !value.remoteId &&
      !value.pendingCreate &&
      !value.pendingPublish &&
      !hasWritten
    )
      return
    await queueSave(value)
    if (generation === session) storageError.value = ''
  }
  async function addPhoto(
    file: File,
    captureDate?: string,
    fingerprint?: string,
    metadata?: {
      capturedAt?: string
      coordinates?: { latitude: number; longitude: number }
      perceptualHash?: string
    },
  ) {
    const generation = session
    const prepared = await prepareImageUpload(file)
    if (generation !== session) return
    const value = capture()
    const photo = {
      id: randomUuid(),
      name: prepared.name,
      file: prepared,
      caption: '',
      captureDate,
      fingerprint,
      ...metadata,
    }
    local.value = {
      ...value,
      dirty: true,
      photos: [...value.photos, photo],
      photoOrder: [...(value.photoOrder ?? value.images.map((image) => image.id)), photo.id],
      captureDates: captureDate
        ? { ...value.captureDates, [photo.id]: captureDate }
        : value.captureDates,
      photoReviewSignature: undefined,
    }
    try {
      await flush()
      assertSession(generation)
    } catch (cause) {
      if (generation === session && local.value) {
        // 只撤回这次未保存的照片，保留等待期间继续输入的文字和其余附件。
        const active = capture()
        const captureDates = { ...active.captureDates }
        delete captureDates[photo.id]
        local.value = {
          ...active,
          photos: active.photos.filter((item) => item.id !== photo.id),
          photoOrder: active.photoOrder?.filter((id) => id !== photo.id),
          captureDates,
          photoReviewSignature: undefined,
        }
        // 旧快照可能还在排队，最后保存撤回结果，防止刷新恢复失败的导入。
        try {
          await flush()
        } catch (recoveryCause) {
          if (generation === session) storageError.value = errorMessage(recoveryCause)
        }
      }
      throw cause
    }
    status.value = online.value ? '照片已暂存在本机，保存时上传' : '照片已暂存在本机，联网后可同步'
  }
  async function replacePhoto(id: string, file: File) {
    const generation = session
    const prepared = await prepareImageUpload(file)
    assertSession(generation)
    const value = capture()
    const previous = value.photos.find((photo) => photo.id === id)
    const image = value.images.find((item) => item.id === id)
    if (!previous && !image) throw new Error('原照片已经移除，请重新选择后编辑。')
    const replacement = {
      id: randomUuid(),
      name: prepared.name,
      file: prepared,
      caption: previous?.caption ?? image?.caption ?? '',
      captureDate: previous?.captureDate ?? value.captureDates?.[id],
    }
    const captions = { ...(value.content.mediaCaptions ?? {}) }
    delete captions[id]
    const content = {
      ...value.content,
      mediaIds: value.content.mediaIds.filter((mediaId) => mediaId !== id),
      mediaCaptions: captions,
    }
    const order = value.photoOrder ?? [
      ...value.images.map((item) => item.id),
      ...value.photos.map((item) => item.id),
    ]
    local.value = {
      ...value,
      content,
      images: value.images.filter((item) => item.id !== id),
      photos: [...value.photos.filter((photo) => photo.id !== id), replacement],
      photoOrder: order.map((photoId) => (photoId === id ? replacement.id : photoId)),
      captureDates: {
        ...value.captureDates,
        ...(replacement.captureDate ? { [replacement.id]: replacement.captureDate } : {}),
      },
      photoReviewSignature: undefined,
      dirty: true,
    }
    try {
      await flush()
      assertSession(generation)
    } catch (cause) {
      if (generation === session && local.value) {
        // 暂存失败恢复原附件；文字可能已继续输入，保留最新正文。
        local.value = {
          ...capture(),
          images: value.images,
          photos: value.photos,
          photoOrder: value.photoOrder,
          captureDates: value.captureDates,
          photoReviewSignature: value.photoReviewSignature,
        }
        // 等待期间可能已有新快照排队，最后再写恢复结果，避免刷新读到失败的替换。
        try {
          await flush()
        } catch (recoveryCause) {
          if (generation === session) storageError.value = errorMessage(recoveryCause)
        }
      }
      throw cause
    }
    status.value = '编辑结果已暂存在本机，保存时上传'
    return replacement.id
  }
  async function removePhoto(id: string) {
    const value = capture()
    const captureDates = { ...value.captureDates }
    delete captureDates[id]
    local.value = {
      ...value,
      photos: value.photos.filter((photo) => photo.id !== id),
      captureDates,
      photoReviewSignature: undefined,
    }
    await flush()
  }
  async function confirmPhotoReview(signature: string) {
    const generation = session
    local.value = { ...capture(), photoReviewSignature: signature }
    await flush()
    assertSession(generation)
  }
  async function verifySession(generation: number) {
    assertSession(generation)
    if (!navigator.onLine) throw new Error('当前处于离线状态，内容已留在本机，联网后可同步。')
    const credential = requireOwner(),
      active = writingOwner()
    if (active?.id !== credential.id || active.grant !== credential.grant)
      throw new Error('本机写作已退出，请重新登录。')
    const user = await api.me()
    assertSession(generation)
    if (user.id !== credential.id)
      throw new Error('当前登录账号已变化，请使用写作时的账号登录后再同步。')
    await refreshCsrf()
    assertSession(generation)
    const latest = writingOwner()
    if (latest?.id !== credential.id || latest.grant !== credential.grant)
      throw new Error('本机写作已退出，请重新登录。')
  }
  async function findConflict(cause: unknown, generation: number): Promise<never> {
    assertSession(generation)
    if (
      isAxiosError(cause) &&
      cause.response?.status === 409 &&
      cause.response?.data?.code === 'REVISION_CONFLICT'
    ) {
      const value = current()
      if (value.remoteId) {
        const latest =
          value.mode === 'edit'
            ? (await api.post(value.remoteId)).post
            : await api.draft(value.remoteId)
        assertSession(generation)
        remote.value = latest
        const active = capture()
        if (
          contentSignature(contentFromRemote(remote.value)) === contentSignature(active.content)
        ) {
          local.value = {
            ...active,
            revision: remote.value.revision,
            cloudSavedAt: remote.value.updatedAt,
            baseline: contentSignature(active.content),
            dirty: false,
          }
          await flush()
          throw new Error('上次修改已同步成功，请再次点击保存或发布。')
        }
        conflict.value = true
      }
    }
    throw cause
  }
  async function uploadPhotos(
    apply: (content: CreatePost, images: LocalDraft['images']) => void,
    generation: number,
  ) {
    assertSession(generation)
    uploadingPhotos.value = current().photos.length > 0
    try {
      while (current().photos.length) {
        const photo = current().photos[0]!
        const image = await api.upload(
          new File([photo.file], photo.name, { type: photo.file.type }),
        )
        assertSession(generation)
        const value = capture()
        const photoOrder = (
          value.photoOrder ?? [
            ...value.images.map((item) => item.id),
            ...value.photos.map((item) => item.id),
          ]
        ).map((id) => (id === photo.id ? image.id : id))
        const captureDates = { ...value.captureDates }
        if (photo.captureDate) captureDates[image.id] = photo.captureDate
        delete captureDates[photo.id]
        const images = [...value.images, { ...image, caption: photo.caption ?? '' }].sort(
          (a, b) => photoOrder.indexOf(a.id) - photoOrder.indexOf(b.id),
        )
        const content = {
          ...value.content,
          mediaIds: images.map((item) => item.id),
          mediaCaptions: Object.fromEntries(images.map((item) => [item.id, item.caption ?? ''])),
        }
        local.value = {
          ...value,
          content,
          images,
          photoOrder,
          captureDates,
          photos: value.photos.filter((item) => item.id !== photo.id),
        }
        apply(content, images)
        await flush()
        assertSession(generation)
      }
    } finally {
      if (generation === session) uploadingPhotos.value = false
    }
  }
  async function sync(
    apply: (content: CreatePost, images: LocalDraft['images']) => void,
  ): Promise<Draft | undefined> {
    const generation = session
    syncing.add(generation)
    try {
      return await syncContent(apply)
    } finally {
      syncing.delete(generation)
      if (generation === session && pendingVersionCheck) {
        pendingVersionCheck = false
        void checkRemoteVersion()
      }
    }
  }
  async function syncContent(
    apply: (content: CreatePost, images: LocalDraft['images']) => void,
  ): Promise<Draft | undefined> {
    const generation = session
    await flush()
    await verifySession(generation)
    if (conflict.value) throw new Error('请先选择需要保留的版本。')
    if (current().pendingPublish) throw new Error('上次发布结果待确认，请点击“确认上次发布”。')
    try {
      // 创建响应丢失时，先重放保存的原请求，再处理后续修改和照片。
      if (current().pendingCreate) {
        const pending = current().pendingCreate!
        const saved = await api.createDraft(pending.input, pending.key)
        assertSession(generation)
        local.value = {
          ...current(),
          remoteId: saved.id,
          revision: saved.revision,
          cloudSavedAt: saved.updatedAt,
          pendingCreate: undefined,
          baseline: contentSignature(contentFromRemote(saved)),
        }
        await flush()
        assertSession(generation)
      }
      await uploadPhotos(apply, generation)
      const value = capture()
      if (value.mode === 'edit') return undefined
      let saved: Draft
      if (value.remoteId) {
        if (!value.dirty) {
          const latest = await api.draft(value.remoteId)
          assertSession(generation)
          if (latest.revision !== value.revision) {
            remote.value = latest
            conflict.value = true
            throw new Error('云端版本已经更新，请先选择保留的版本。')
          }
          local.value = { ...current(), cloudSavedAt: latest.updatedAt }
          return latest
        }
        saved = await api.saveDraft(value.remoteId, { ...value.content, revision: value.revision })
      } else {
        const pendingCreate = { key: randomUuid(), input: { ...value.content, revision: 0 } }
        local.value = { ...value, pendingCreate }
        await flush()
        assertSession(generation)
        saved = await api.createDraft(pendingCreate.input, pendingCreate.key)
      }
      assertSession(generation)
      local.value = {
        ...current(),
        remoteId: saved.id,
        revision: saved.revision,
        cloudSavedAt: saved.updatedAt,
        pendingCreate: undefined,
        baseline: contentSignature(contentFromRemote(saved)),
      }
      await flush()
      assertSession(generation)
      status.value = '草稿已同步，仅自己可见'
      announceDraftRevision({
        ownerId: requireOwner().id,
        kind: 'draft',
        remoteId: saved.id,
        revision: saved.revision,
      })
      return saved
    } catch (cause) {
      return findConflict(cause, generation)
    }
  }
  async function publish(
    apply: (content: CreatePost, images: LocalDraft['images']) => void,
    validate?: (content: CreatePost) => void,
  ) {
    const generation = session
    await flush()
    await verifySession(generation)
    let value = current()
    if (value.mode === 'edit') {
      await sync(apply)
      assertSession(generation)
      value = capture()
      validate?.(value.content)
      const { kind: _kind, visibility: _visibility, circleId: _circle, ...content } = value.content
      try {
        await api.editPost(value.remoteId!, { ...content, revision: value.revision })
      } catch (cause) {
        return findConflict(cause, generation)
      }
    } else {
      if (!value.pendingPublish) {
        const saved = await sync(apply)
        assertSession(generation)
        validate?.(capture().content)
        const pendingPublish = {
          key: randomUuid(),
          draftId: saved!.id,
          revision: saved!.revision,
        }
        local.value = { ...current(), pendingPublish }
        await flush()
        assertSession(generation)
      }
      const pending = current().pendingPublish!
      try {
        await api.publishDraft(pending.draftId, pending.revision, pending.key)
      } catch (cause) {
        assertSession(generation)
        if (isAxiosError(cause) && cause.response && cause.response.status < 500) {
          local.value = { ...current(), pendingPublish: undefined }
          await flush()
        }
        return findConflict(cause, generation)
      }
    }
    assertSession(generation)
    await discard()
  }
  async function chooseCloud(apply: (content: CreatePost, images: LocalDraft['images']) => void) {
    if (!remote.value) return
    const value = current(),
      content = contentFromRemote(remote.value)
    local.value = {
      ...value,
      content,
      images: remote.value.images,
      photos: [],
      photoOrder: remote.value.images.map((image) => image.id),
      revision: remote.value.revision,
      cloudSavedAt: remote.value.updatedAt,
      baseline: contentSignature(content),
      dirty: false,
      pendingCreate: undefined,
      pendingPublish: undefined,
    }
    apply(content, remote.value.images)
    conflict.value = false
    await flush()
  }
  async function chooseLocal() {
    if (!remote.value) return
    const generation = session
    // 此选择仅更新预期版本，仍必须通过下一次服务端 revision 检查。
    local.value = {
      ...capture(),
      revision: remote.value.revision,
      baseline: contentSignature(contentFromRemote(remote.value)),
      pendingPublish: undefined,
    }
    conflict.value = false
    await flush()
    assertSession(generation)
    status.value = '已选择本机版本，点击同步或保存以确认'
  }
  async function discard() {
    const value = local.value
    const credential = owner
    const generation = session
    await writes.catch(() => {})
    if (value && credential) await removeLocalDraft(value.id, credential)
    // 清理成功后才结束会话；失败时保留内容与幂等键，迟到结果也不能清空新草稿。
    if (generation === session) {
      ++session
      local.value = undefined
    }
  }
  function pause() {
    ++session
    uploadingPhotos.value = false
    local.value = undefined
  }
  function connection() {
    online.value = navigator.onLine
    if (online.value && local.value?.dirty) status.value = '网络已恢复，有本机内容待同步'
  }
  async function checkRemoteVersion() {
    const value = local.value
    if (!value?.remoteId || !online.value || value.pendingPublish) return
    const generation = session
    if (syncing.has(generation)) {
      pendingVersionCheck = true
      return
    }
    if (checkingVersion === generation) return
    checkingVersion = generation
    try {
      const latest =
        value.mode === 'edit'
          ? (await api.post(value.remoteId)).post
          : await api.draft(value.remoteId)
      assertSession(generation)
      if (syncing.has(generation)) {
        pendingVersionCheck = true
        return
      }
      if (latest.revision > current().revision) {
        remote.value = latest
        conflict.value = true
        status.value = '另一标签页或设备已更新，请选择需要保留的版本'
      }
    } catch {
      // 聚焦检查是辅助提示，网络失败不改变本机内容，提交仍检查 revision。
    } finally {
      if (checkingVersion === generation) checkingVersion = undefined
    }
  }
  function revisionChanged(event: StorageEvent) {
    if (event.key !== DRAFT_REVISION_EVENT) return
    const notice = readDraftRevision(event.newValue),
      value = local.value
    if (
      notice &&
      value &&
      notice.ownerId === owner?.id &&
      notice.remoteId === value.remoteId &&
      notice.kind === (value.mode === 'edit' ? 'edit' : 'draft') &&
      notice.revision > value.revision
    )
      void checkRemoteVersion()
  }
  const unregister = registerLocalEditor(flush)
  window.addEventListener('online', connection)
  window.addEventListener('offline', connection)
  window.addEventListener('pagehide', checkpoint)
  window.addEventListener('storage', revisionChanged)
  window.addEventListener('focus', checkRemoteVersion)
  onBeforeUnmount(() => {
    checkpoint()
    ++session
    unregister()
    window.removeEventListener('online', connection)
    window.removeEventListener('offline', connection)
    window.removeEventListener('pagehide', checkpoint)
    window.removeEventListener('storage', revisionChanged)
    window.removeEventListener('focus', checkRemoteVersion)
  })
  function organizePhotos(items: { id: string; caption?: string }[]) {
    const generation = session
    const value = capture()
    const captions = new Map(items.map((item) => [item.id, item.caption ?? '']))
    local.value = {
      ...value,
      dirty: true,
      photoOrder: items.map((item) => item.id),
      captureDates: Object.fromEntries(
        items.flatMap((item) =>
          value.captureDates?.[item.id] ? [[item.id, value.captureDates[item.id]!]] : [],
        ),
      ),
      photoReviewSignature: undefined,
      photos: value.photos
        .filter((photo) => captions.has(photo.id))
        .map((photo) => ({ ...photo, caption: captions.get(photo.id) })),
    }
    void flush().catch((cause) => {
      if (generation === session) storageError.value = errorMessage(cause)
    })
  }
  function retainPhoto(id: string): () => void {
    const generation = session,
      value = current()
    const photo = value.photos.find((item) => item.id === id)
    const captureDate = value.captureDates?.[id]
    return () => {
      const active = assertSession(generation)
      local.value = {
        ...active,
        photos:
          photo && !active.photos.some((item) => item.id === id)
            ? [...active.photos, photo]
            : active.photos,
        captureDates: captureDate
          ? { ...active.captureDates, [id]: captureDate }
          : active.captureDates,
        photoReviewSignature: undefined,
      }
    }
  }
  return {
    local,
    photos,
    storageError,
    status,
    online,
    remote,
    conflict,
    uploadingPhotos,
    lastLocalSavedAt,
    lastCloudSavedAt,
    checkRemoteVersion,
    start,
    checkpoint,
    flush,
    addPhoto,
    confirmPhotoReview,
    replacePhoto,
    removePhoto,
    organizePhotos,
    retainPhoto,
    sync,
    publish,
    chooseCloud,
    chooseLocal,
    discard,
    pause,
  }
}
