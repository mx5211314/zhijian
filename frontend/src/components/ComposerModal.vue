<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { prefersReducedMotion } from '../lib/reduced-motion'
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import {
  CalendarDays,
  Camera,
  ChevronDown,
  ChevronUp,
  FilePenLine,
  ImagePlus,
  Link2,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  PenLine,
  Save,
  Send,
  Users,
} from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import PhotoOrganizer from './PhotoOrganizer.vue'
import PhotoLightEdit from './PhotoLightEdit.vue'
import SmartOrganization from './SmartOrganization.vue'
import { mediaCaptions } from '../lib/content-organization'
import MentionPicker from './MentionPicker.vue'
import { useSpaceStore } from '../stores/space'
import { useAuthStore } from '../stores/auth'
import { errorMessage } from '../lib/api'
import { contentFromRemote, contentSignature } from '../lib/local-drafts'
import { savedTime, shortSavedTime } from '../lib/draft-autosave'
import { useLocalWriting } from '../composables/use-local-writing'
import { useSaveState } from '../composables/use-save-state'
import { useConfirmationStore } from '../stores/confirmation'
import SaveFeedback from './SaveFeedback.vue'
import { useComposerViewport } from '../composables/use-composer-viewport'
import { usePublishPreflight } from '../composables/use-publish-preflight'
import PublishPreflight from './PublishPreflight.vue'
import MemoryTemplatePicker from './MemoryTemplatePicker.vue'
import { publishBlockers } from '../lib/publish-preflight'
import { IMAGE_ACCEPT, inspectPhotoImport } from '../lib/image-upload'
import type { CreatePost, Draft, Media, PostKind } from '../types'

const space = useSpaceStore()
const auth = useAuthStore()
const kind = ref<PostKind>('NOTE'),
  scope = ref('self'),
  title = ref(''),
  body = ref(''),
  location = ref(''),
  linkUrl = ref(''),
  occurredOn = ref(''),
  timeLabel = ref('')
const images = ref<Media[]>([]),
  error = ref(''),
  busy = ref(false),
  autosaving = ref(false),
  uploading = ref(false),
  showExtras = ref(false),
  draft = ref<Draft>(),
  baseline = ref('')
const fileInput = ref<HTMLInputElement>()
const cameraInput = ref<HTMLInputElement>()
const photoEditor = ref<{ review: () => Promise<void> }>()
const photoEditDirty = ref(false)
const photoEditProcessing = ref(false)
const { scrollArea, keepInputVisible, cancelReveal, viewportStyle } = useComposerViewport(
  () => space.composer,
)
function bindScrollArea(element: unknown) {
  scrollArea.value = element as HTMLElement | undefined
}
const mentionUserIds = ref<number[]>([])
const photoPreviewOpen = ref(false)
const reviewPrivacy = ref(false)
const reviewDate = ref(false)
const reviewOrder = ref(false)
const confirmedPhotoSignature = ref('')
let photoReviewRequest = 0
const seenPhotoFingerprints = new Set<string>()
watch(
  scope,
  (value, previous) => {
    if (value !== previous) mentionUserIds.value = []
  },
  { flush: 'sync' },
)
const ready = ref(false)
const originalScope = ref('self')
const showDetails = ref(false)
const detailsPanel = ref<HTMLDetailsElement>()
const detailsTrigger = ref<HTMLElement>()
const extrasTrigger = ref<HTMLButtonElement>()
const detailsId = useId()
const extrasId = useId()
const extraCount = computed(
  () =>
    [occurredOn.value, timeLabel.value, location.value, linkUrl.value].filter((value) =>
      value.trim(),
    ).length,
)
async function returnToOption(trigger?: HTMLElement) {
  await nextTick()
  trigger?.focus({ preventScroll: true })
  const box = trigger?.getBoundingClientRect()
  const area = scrollArea.value
  if (!box || !area) return
  const bounds = area.getBoundingClientRect()
  if (box.top < bounds.top + 12) area.scrollTop += box.top - bounds.top - 12
  else if (box.bottom > bounds.bottom - 12) area.scrollTop += box.bottom - bounds.bottom + 12
}
function collapseDetails() {
  showDetails.value = false
  templateMode.value = false
  if (detailsPanel.value) detailsPanel.value.open = false
  void returnToOption(detailsTrigger.value)
}
function collapseExtras() {
  showExtras.value = false
  void returnToOption(extrasTrigger.value)
}
function optionKeyboard(event: KeyboardEvent, section: 'details' | 'extras') {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  if (section === 'details' ? !showDetails.value : !showExtras.value) return
  event.preventDefault()
  event.stopPropagation()
  if (section === 'details') collapseDetails()
  else collapseExtras()
}
const writing = useLocalWriting(() => ({ content: payload(), images: images.value }))
const preflight = usePublishPreflight(() => ({
  content: payload(),
  images: images.value,
  circles: space.circles,
  local: writing.local.value,
  uploading: uploading.value || writing.uploadingPhotos.value,
  confirmAudience:
    space.composerMode !== 'new' && scope.value !== 'self' && scope.value !== originalScope.value,
}))
const preflightArea = ref<HTMLElement>()
const photoPreviews = ref<{ id: string; url: string }[]>([])
const organizedPhotos = computed(() => {
  const items: Media[] = [
    ...images.value,
    ...writing.photos.value.map((photo) => ({
      id: photo.id,
      url: photoPreviews.value.find((preview) => preview.id === photo.id)?.url ?? '',
      width: 0,
      height: 0,
      caption: photo.caption ?? '',
    })),
  ]
  const order = writing.local.value?.photoOrder ?? items.map((image) => image.id)
  return items.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
})
const needsPhotoReview = computed(() => writing.photos.value.length > 0)
const photoReviewSignature = computed(() =>
  JSON.stringify({
    visibility: scope.value === 'self' ? 'SELF' : 'CIRCLE',
    circleId: scope.value === 'self' ? undefined : Number(scope.value),
    occurredOn: occurredOn.value,
    location: location.value,
    photoOrder: organizedPhotos.value.map((photo) => [photo.id, photo.caption ?? '']),
    captureDates: writing.local.value?.captureDates ?? {},
  }),
)
const photoReviewConfirmed = computed(
  () =>
    !needsPhotoReview.value ||
    (confirmedPhotoSignature.value === photoReviewSignature.value &&
      reviewPrivacy.value &&
      reviewDate.value &&
      reviewOrder.value),
)
watch(photoReviewSignature, () => {
  ++photoReviewRequest
  reviewPrivacy.value = reviewDate.value = reviewOrder.value = false
  confirmedPhotoSignature.value = ''
})
function confirmPhotoReview() {
  if (!reviewPrivacy.value || !reviewDate.value || !reviewOrder.value) return
  error.value = ''
  const generation = editorGeneration
  const request = ++photoReviewRequest
  const signature = photoReviewSignature.value
  confirmedPhotoSignature.value = signature
  void writing.confirmPhotoReview(signature).catch((cause) => {
    if (
      !currentEditor(generation) ||
      request !== photoReviewRequest ||
      signature !== photoReviewSignature.value
    )
      return
    confirmedPhotoSignature.value = ''
    error.value = errorMessage(cause)
  })
}
function adoptCaptureDate(photoId: string) {
  const captureDate = writing.local.value?.captureDates?.[photoId]
  if (!captureDate) return
  occurredOn.value = captureDate
  showExtras.value = true
}
function organizePhotos(items: Media[]) {
  const uploaded = new Set(images.value.map((image) => image.id))
  images.value = items.filter((image) => uploaded.has(image.id))
  writing.organizePhotos(items)
}
const removedPhotoActions = new Map<string, () => void>()
function rememberRemovedPhoto(image: Media) {
  const generation = editorGeneration
  const uploaded = images.value.find((item) => item.id === image.id)
  const restoreLocal = writing.retainPhoto(image.id)
  removedPhotoActions.set(image.id, () => {
    if (generation !== editorGeneration || !ready.value || !space.composer) return
    restoreLocal()
    if (uploaded && !images.value.some((item) => item.id === image.id))
      images.value = [...images.value, uploaded]
  })
}
function restoreRemovedPhoto(image: Media) {
  removedPhotoActions.get(image.id)?.()
}
const sourcePhotoFiles = computed<Record<string, Blob>>(() =>
  Object.fromEntries(writing.photos.value.map((photo) => [photo.id, photo.file])),
)
async function applyPhotoEdit(result: {
  original: Media
  file: File
  width: number
  height: number
}): Promise<boolean> {
  if (busy.value || autosaving.value || uploading.value) return false
  const generation = editorGeneration
  const oldCaption = result.original.caption ?? ''
  const previousOrder = organizedPhotos.value
  uploading.value = true
  error.value = ''
  try {
    const replacementId = await writing.replacePhoto(result.original.id, result.file)
    assertEditor(generation)
    await nextTick()
    assertEditor(generation)
    const preview = photoPreviews.value.find((item) => item.id === replacementId)
    if (!preview) throw new Error('编辑结果暂存失败，原照片仍然保留。')
    const edited: Media = {
      id: replacementId,
      url: preview.url,
      width: result.width,
      height: result.height,
      caption: oldCaption,
    }
    const next = previousOrder.map((image) => (image.id === result.original.id ? edited : image))
    images.value = images.value.filter((image) => image.id !== result.original.id)
    organizePhotos(next)
    return true
  } catch (cause) {
    if (currentEditor(generation)) error.value = errorMessage(cause)
    return false
  } finally {
    if (currentEditor(generation)) uploading.value = false
  }
}
watch(writing.photos, (photos) => {
  photoPreviews.value.forEach((photo) => URL.revokeObjectURL(photo.url))
  photoPreviews.value = photos.map((photo) => ({
    id: photo.id,
    url: URL.createObjectURL(photo.file),
  }))
})
onBeforeUnmount(() => photoPreviews.value.forEach((photo) => URL.revokeObjectURL(photo.url)))
let autosaveTimer: ReturnType<typeof setTimeout> | undefined
let editorGeneration = 0
function currentEditor(generation: number) {
  return generation === editorGeneration && space.composer
}
function assertEditor(generation: number) {
  if (!currentEditor(generation)) throw new Error('原草稿已关闭，请在当前草稿中重新操作。')
}
const editing = computed(() => space.composerMode === 'edit')
const templateMode = ref(false)
const templateResetKey = ref(0)
watch(
  kind,
  (value) => {
    if (value !== 'MEMORY') templateMode.value = false
  },
  { flush: 'sync' },
)
function setTemplateMode(value: boolean) {
  templateMode.value = value
}
function toggleDetails(event: Event) {
  showDetails.value = (event.target as HTMLDetailsElement).open
  if (!showDetails.value) templateMode.value = false
}
function preventImplicitPublish(event: KeyboardEvent) {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  // 模板表单可用回车独立保存；普通输入不隐式触发外层发布。
  if (target.closest('form')?.classList.contains('composer-form')) event.preventDefault()
}
const pending = computed(
  () => busy.value || autosaving.value || uploading.value || photoEditProcessing.value,
)
const textLocked = computed(() => !ready.value || (busy.value && !writing.uploadingPhotos.value))
const cloudSaveFullTime = computed(
  () => writing.lastCloudSavedAt.value && savedTime(writing.lastCloudSavedAt.value),
)
const cloudSaveTime = computed(
  () => writing.lastCloudSavedAt.value && shortSavedTime(writing.lastCloudSavedAt.value),
)
const localSaveFullTime = computed(
  () => writing.lastLocalSavedAt.value && savedTime(writing.lastLocalSavedAt.value),
)
const localSaveTime = computed(
  () => writing.lastLocalSavedAt.value && shortSavedTime(writing.lastLocalSavedAt.value),
)
const scopeLabel = computed(() =>
  scope.value === 'self' ? '只有你能看到' : preflight.audience.value,
)
const modalTitle = computed(() =>
  editing.value
    ? kind.value === 'MEMORY'
      ? '编辑共同回忆'
      : '编辑这件小事'
    : space.composerMode === 'draft'
      ? '继续写草稿'
      : kind.value === 'MEMORY'
        ? '发起共同回忆'
        : '记一件小事',
)
const availableCircles = computed(() =>
  space.circles.filter((circle) => circle.status === 'ACTIVE' || String(circle.id) === scope.value),
)
const missingCircle = computed(
  () =>
    scope.value !== 'self' && !space.circles.some((circle) => String(circle.id) === scope.value),
)
function payload(): CreatePost {
  return {
    kind: kind.value,
    visibility: scope.value === 'self' ? 'SELF' : 'CIRCLE',
    circleId: scope.value === 'self' ? undefined : Number(scope.value),
    title: title.value,
    body: body.value,
    mentionUserIds: scope.value === 'self' ? [] : mentionUserIds.value,
    occurredOn: occurredOn.value || undefined,
    timeLabel: timeLabel.value,
    location: location.value,
    linkUrl: linkUrl.value,
    mediaIds: images.value.map((image) => image.id),
    mediaCaptions: mediaCaptions(images.value),
  }
}
function applyContent(content: CreatePost, pictures: Media[]) {
  kind.value = content.kind
  scope.value = content.visibility === 'SELF' ? 'self' : String(content.circleId)
  title.value = content.title
  body.value = content.body
  templateMode.value = false
  templateResetKey.value++
  mentionUserIds.value = [...(content.mentionUserIds ?? [])]
  location.value = content.location
  linkUrl.value = content.linkUrl
  occurredOn.value = content.occurredOn || ''
  timeLabel.value = content.timeLabel
  images.value = pictures.map((image) => ({
    ...image,
    caption: content.mediaCaptions?.[image.id] ?? image.caption ?? '',
  }))
}
watch(
  [() => space.composer, () => space.composerSource],
  async ([open]) => {
    const generation = ++editorGeneration
    removedPhotoActions.clear()
    photoEditDirty.value = photoEditProcessing.value = false
    seenPhotoFingerprints.clear()
    photoPreviewOpen.value = false
    confirmedPhotoSignature.value = ''
    reviewPrivacy.value = reviewDate.value = reviewOrder.value = false
    ready.value = false
    preflight.reset()
    busy.value = autosaving.value = uploading.value = false
    clearTimeout(autosaveTimer)
    writing.pause()
    if (!open) return
    const source = space.composerSource
    const prefill = space.composerMode === 'new' ? space.composerPrefill : undefined
    draft.value = space.composerMode === 'draft' ? (source as Draft) : undefined
    kind.value = source?.kind ?? space.composerKind
    scope.value = source
      ? source.visibility === 'SELF'
        ? 'self'
        : String(source.circleId)
      : String(space.composerCircle ?? 'self')
    originalScope.value = scope.value
    showDetails.value = false
    title.value = source?.title ?? prefill?.title ?? ''
    body.value = source?.body ?? ''
    templateMode.value = false
    templateResetKey.value++
    mentionUserIds.value = source?.mentions?.map((person) => person.id) ?? []
    location.value = source?.location ?? prefill?.location ?? ''
    linkUrl.value = source?.linkUrl ?? ''
    occurredOn.value = source?.occurredOn ?? prefill?.occurredOn ?? ''
    timeLabel.value = source?.timeLabel ?? ''
    images.value = [...(source?.images ?? [])]
    error.value = ''
    showExtras.value = !!(location.value || linkUrl.value || occurredOn.value || timeLabel.value)
    baseline.value = contentSignature(payload())
    try {
      const restored = await writing.start(space.composerMode, source)
      if (!currentEditor(generation)) return
      space.composerMode = restored.mode
      applyContent(restored.content, restored.images)
      if (
        restored.photoReviewSignature &&
        restored.photoReviewSignature === photoReviewSignature.value
      ) {
        // 仅恢复与当前照片、日期和可见范围完全匹配的检查结果。
        confirmedPhotoSignature.value = restored.photoReviewSignature
        reviewPrivacy.value = reviewDate.value = reviewOrder.value = true
      } else {
        confirmedPhotoSignature.value = ''
      }
      showExtras.value = !!(location.value || linkUrl.value || occurredOn.value || timeLabel.value)
      saveState.reset()
      ready.value = true
    } catch (cause) {
      if (currentEditor(generation)) error.value = errorMessage(cause)
    }
  },
  { immediate: true, flush: 'sync' },
)
// 文本和附件均参与防抖；打开已有草稿本身不会产生新修订。
const snapshot = computed(() => contentSignature(payload()))
const hasContent = computed(() =>
  Boolean(
    body.value ||
    title.value ||
    location.value ||
    linkUrl.value ||
    occurredOn.value ||
    timeLabel.value ||
    images.value.length ||
    writing.photos.value.length,
  ),
)
function scheduleAutosave() {
  clearTimeout(autosaveTimer)
  if (
    !space.composer ||
    !ready.value ||
    (preflight.open.value && (preflight.current.value || preflight.checking.value)) ||
    !writing.online.value ||
    writing.conflict.value ||
    editing.value ||
    writing.photos.value.length > 0 ||
    pending.value ||
    (snapshot.value === baseline.value && !writing.photos.value.length) ||
    (!draft.value && !hasContent.value)
  )
    return
  autosaveTimer = setTimeout(() => void autosaveSilently(), 1200)
}
watch([snapshot, uploading], scheduleAutosave)
watch(
  writing.conflict,
  (conflicted) => {
    if (conflicted) clearTimeout(autosaveTimer)
  },
  { flush: 'sync' },
)
watch(
  writing.online,
  (online) => {
    if (!online) clearTimeout(autosaveTimer)
  },
  { flush: 'sync' },
)
watch(
  snapshot,
  () => {
    if (ready.value && space.composer) writing.checkpoint()
  },
  { flush: 'sync' },
)
onBeforeUnmount(() => {
  ++editorGeneration
  clearTimeout(autosaveTimer)
})
async function upload(event: Event) {
  const input = event.target as HTMLInputElement,
    files = Array.from(input.files ?? [])
  input.value = ''
  if (pending.value || !files.length) return
  const slots = Math.max(0, 6 - images.value.length - writing.photos.value.length)
  if (!slots) {
    error.value = '每条记录最多 6 张图片'
    return
  }
  const accepted = files.slice(0, slots)
  uploading.value = true
  error.value = ''
  const generation = editorGeneration
  const failures: string[] =
    files.length > slots ? [`本次最多还能导入 ${slots} 张，超出部分已跳过。`] : []
  const batchFingerprints = new Set<string>()
  try {
    for (const file of accepted) {
      if (!currentEditor(generation)) return
      try {
        const inspected = await inspectPhotoImport(file)
        if (!currentEditor(generation)) return
        if (
          inspected.fingerprint &&
          (batchFingerprints.has(inspected.fingerprint) ||
            writing.photos.value.some((photo) => photo.fingerprint === inspected.fingerprint))
        ) {
          failures.push(`已跳过完全相同的照片：${file.name}`)
          continue
        }
        await writing.addPhoto(file, inspected.captureDate, inspected.fingerprint, inspected)
        if (inspected.fingerprint) {
          batchFingerprints.add(inspected.fingerprint)
          seenPhotoFingerprints.add(inspected.fingerprint)
        }
      } catch (cause) {
        if (!currentEditor(generation)) return
        failures.push(`无法导入「${file.name}」：${errorMessage(cause)}`)
      }
    }
    if (currentEditor(generation)) error.value = failures.join('\n')
  } finally {
    if (currentEditor(generation)) {
      uploading.value = false
      scheduleAutosave()
    }
  }
}
/** 本机先落盘，再把附件和正文同步到本人云端草稿。 */
async function persistDraft(generation: number): Promise<Draft> {
  const saved = await writing.sync(applyContent)
  assertEditor(generation)
  if (!saved) throw new Error('这份内容需要通过保存修改提交。')
  draft.value = saved
  baseline.value = contentSignature(contentFromRemote(saved))
  return saved
}
async function autosaveSilently() {
  if (
    !space.composer ||
    !ready.value ||
    (preflight.open.value && (preflight.current.value || preflight.checking.value)) ||
    editing.value ||
    pending.value ||
    writing.conflict.value ||
    !writing.online.value ||
    writing.local.value?.pendingPublish
  )
    return
  const generation = editorGeneration
  if (!saveState.start()) return
  autosaving.value = true
  let succeeded = false
  try {
    const saved = await persistDraft(generation)
    saveState.succeed(saveSnapshot(contentFromRemote(saved)))
    error.value = ''
    succeeded = true
    space.refreshKey++
  } catch (cause) {
    if (currentEditor(generation)) {
      saveState.fail(cause)
      error.value = errorMessage(cause)
    }
  } finally {
    if (currentEditor(generation)) {
      autosaving.value = false
      // 慢请求期间的新输入仍是未保存修改，成功后串行启动下一轮防抖。
      if (succeeded) scheduleAutosave()
    }
  }
}
async function saveDraft() {
  if (pending.value) return
  if (photoEditDirty.value) {
    error.value = '照片还有未确认的调整，请先确认替换照片，或撤销调整。'
    await photoEditor.value?.review()
    return
  }
  if (!photoReviewConfirmed.value) {
    error.value = '请先检查照片导入预览，并确认日期、可见范围和照片顺序。'
    photoPreviewOpen.value = true
    return
  }
  const generation = editorGeneration
  if (!saveState.start()) return
  clearTimeout(autosaveTimer)
  busy.value = true
  error.value = ''
  try {
    await writing.flush()
    assertEditor(generation)
    const synced = writing.online.value
    if (synced) {
      await persistDraft(generation)
      await writing.discard()
    }
    assertEditor(generation)
    saveState.succeed()
    space.message(
      synced
        ? '草稿已保存，可以从“我的草稿”继续写。'
        : '草稿已保存在本机，联网后可从“我的草稿”同步。',
    )
    space.composer = false
    if (synced) await space.changed()
    else space.refreshKey++
  } catch (cause) {
    if (currentEditor(generation)) {
      saveState.fail(cause)
      error.value = errorMessage(cause)
    }
  } finally {
    if (currentEditor(generation)) {
      ready.value = true
      busy.value = false
    }
  }
}
async function publish() {
  const generation = editorGeneration
  if (
    !ready.value ||
    pending.value ||
    preflight.checking.value ||
    !writing.online.value ||
    writing.conflict.value
  ) {
    if (uploading.value || writing.uploadingPhotos.value)
      error.value = '还有图片正在处理或上传，请等待完成后再发布。'
    return
  }
  if (photoEditDirty.value) {
    error.value = '照片还有未确认的调整，请先确认替换照片，或撤销调整。'
    await photoEditor.value?.review()
    return
  }
  clearTimeout(autosaveTimer)
  if (!writing.local.value?.pendingPublish && !(await preflight.check())) {
    await nextTick()
    preflightArea.value?.scrollIntoView({
      block: 'nearest',
      behavior: prefersReducedMotion() ? 'instant' : 'smooth',
    })
    return
  }
  // 检查等待期间可能已经打开另一份草稿，或被其他保存占用。
  if (
    !currentEditor(generation) ||
    !ready.value ||
    pending.value ||
    (!writing.local.value?.pendingPublish && !preflight.approved.value)
  )
    return
  if (!photoReviewConfirmed.value) {
    error.value = '请先检查照片导入预览，并确认日期、可见范围和照片顺序。'
    photoPreviewOpen.value = true
    return
  }
  const wasEditing = editing.value
  const audienceConfirmed = JSON.stringify([scope.value, payload().visibility, payload().circleId])
  if (!saveState.start()) return
  clearTimeout(autosaveTimer)
  busy.value = true
  error.value = ''
  try {
    await writing.publish(applyContent, (content) => {
      assertEditor(generation)
      if (JSON.stringify([scope.value, content.visibility, content.circleId]) !== audienceConfirmed)
        throw new Error('发布范围已变化，请重新检查并确认可见范围。')
      const problems = publishBlockers({ content, circles: space.circles, uploading: false })
      if (problems.length) throw new Error(problems.join('\n'))
    })
    assertEditor(generation)
    saveState.succeed()
    space.message(
      wasEditing
        ? '修改已保存，朋友的补充和原来的隐私范围都保留。'
        : '记下来了。又多了一件值得回看的小事。',
    )
    space.composer = false
    await space.changed()
  } catch (cause) {
    if (currentEditor(generation)) {
      saveState.fail(cause)
      error.value = errorMessage(cause)
    }
  } finally {
    if (currentEditor(generation)) {
      ready.value = true
      busy.value = false
    }
  }
}
async function close() {
  if (pending.value) return
  const generation = editorGeneration
  if (
    (saveState.dirty.value || photoEditDirty.value) &&
    !(await useConfirmationStore().ask({
      title: '还有未保存的修改',
      message: photoEditDirty.value
        ? '照片还有未确认的调整。关闭会放弃这些调整；正文、照片说明和原照片会留在本机草稿。'
        : '这次修改还未保存到账号。可以留在本机草稿后关闭，或继续编辑。',
      confirmLabel: '留在本机并关闭',
      cancelLabel: '继续编辑',
    }))
  )
    return
  if (!currentEditor(generation) || pending.value) return
  clearTimeout(autosaveTimer)
  try {
    await writing.flush()
    assertEditor(generation)
    space.composer = false
    space.refreshKey++
    if (hasContent.value) space.message('未完成内容已留在本机，可从“我的草稿”继续。')
  } catch (cause) {
    if (currentEditor(generation)) error.value = errorMessage(cause)
  }
}
async function resolveVersion(keepLocal: boolean) {
  if (pending.value) return
  const generation = editorGeneration
  busy.value = true
  try {
    if (keepLocal) await writing.chooseLocal()
    else {
      ready.value = false
      await writing.chooseCloud(applyContent)
      assertEditor(generation)
      baseline.value = contentSignature(payload())
      saveState.reset()
    }
    assertEditor(generation)
    error.value = ''
  } catch (cause) {
    if (currentEditor(generation)) error.value = errorMessage(cause)
  } finally {
    if (currentEditor(generation)) {
      ready.value = true
      busy.value = false
    }
  }
}
function saveSnapshot(content = payload()) {
  return JSON.stringify([
    contentSignature(content),
    writing.local.value?.photos.map((photo) => [photo.id, photo.caption]),
    writing.local.value?.photoOrder,
    photoEditDirty.value,
  ])
}
const saveState = useSaveState({
  snapshot: () => saveSnapshot(),
  active: () => space.composer && ready.value,
  identity: () => space.composerSource?.id,
  busy: pending,
  canRetry: () => !writing.conflict.value,
  retry: () => (editing.value || writing.local.value?.pendingPublish ? publish() : saveDraft()),
})
</script>
<template>
  <BaseModal
    :open="space.composer"
    :title="modalTitle"
    :busy="pending"
    class="composer-modal"
    mobile-full-screen
    :style="viewportStyle"
    @close="close"
  >
    <form
      :aria-busy="busy || uploading"
      @submit.prevent="publish"
      @keydown.enter="preventImplicitPublish"
      class="composer-form"
      novalidate
    >
      <p class="composer-current-scope">
        <LockKeyhole :size="14" aria-hidden="true" />当前范围：{{ scopeLabel
        }}<span v-if="kind === 'MEMORY' && scope === 'self'"> · 选择圈子后，朋友才可以补充</span>
      </p>
      <div
        :ref="bindScrollArea"
        class="composer-scroll"
        tabindex="0"
        role="region"
        aria-label="记录编辑区"
        @focusin="keepInputVisible"
        @pointerdown.capture="cancelReveal"
      >
        <fieldset :disabled="textLocked" class="composer-fields">
          <div class="composer-draft-status field-hint" role="status" aria-live="polite">
            {{
              writing.uploadingPhotos.value
                ? '照片上传中，可以继续编辑标题和正文；上传完成后会保存最新文字。'
                : !writing.online.value
                  ? '正在离线写作，文字和待上传照片会保存在本机。'
                  : writing.status.value || '文字自动暂存在本机，草稿仅自己可见。'
            }}
            <button
              v-if="
                writing.online.value &&
                !needsPhotoReview &&
                writing.local.value?.dirty &&
                !editing &&
                !writing.local.value?.pendingPublish
              "
              type="button"
              class="text-link ml-2"
              :disabled="pending || writing.conflict.value"
              @click="autosaveSilently"
            >
              同步草稿
            </button>
          </div>
          <p v-if="writing.storageError.value" class="error-text" role="alert">
            {{ writing.storageError.value }}
          </p>
          <section
            v-if="writing.conflict.value"
            class="paper-panel p-4 space-y-3"
            aria-label="选择保留版本"
          >
            <p class="font-medium">另一标签页或设备已经修改了这份内容，请选择保留的版本。</p>
            <div class="grid sm:grid-cols-2 gap-3">
              <div>
                <h3>本机版本</h3>
                <p class="post-text line-clamp-5">{{ title }} {{ body }}</p>
                <p class="field-hint">{{ images.length + writing.photos.value.length }} 张照片</p>
              </div>
              <div>
                <h3>云端版本</h3>
                <p class="post-text line-clamp-5">
                  {{ writing.remote.value?.title }} {{ writing.remote.value?.body }}
                </p>
                <p class="field-hint">{{ writing.remote.value?.images.length }} 张照片</p>
              </div>
            </div>
            <div class="flex gap-2 flex-wrap">
              <button type="button" class="button" @click="resolveVersion(false)">
                保留云端版本</button
              ><button type="button" class="button button-primary" @click="resolveVersion(true)">
                保留本机版本
              </button>
            </div>
          </section>
          <p v-if="writing.local.value?.pendingPublish" class="field-hint">
            上次发布结果尚待确认，请先确认，再进行下一次编辑。
          </p>
          <fieldset
            :disabled="Boolean(writing.local.value?.pendingPublish)"
            class="composer-fields"
          >
            <p v-if="editing" class="field-hint flex items-start gap-2">
              <LockKeyhole
                :size="14"
                class="shrink-0 mt-0.5"
              />编辑保留原圈子、可见范围和发布时间。已生成的公开链接会撤回，需要重新预览分享。
            </p>
            <label class="field"
              ><span class="field-label">{{
                kind === 'MEMORY' ? '从你的视角开始，朋友可以接着补充' : '今天有什么想留住的？'
              }}</span
              ><textarea
                v-if="!templateMode"
                v-model="body"
                class="input !min-h-32"
                maxlength="10000"
                required
                placeholder="不用很精彩，一点点日常也很好。"
                @keydown.ctrl.enter.prevent="publish"
                @keydown.meta.enter.prevent="publish"
              />
            </label>
            <nav class="composer-entry-points" aria-label="选择记录方式">
              <button
                type="button"
                class="button"
                :disabled="
                  pending ||
                  organizedPhotos.length >= 6 ||
                  Boolean(writing.local.value?.pendingPublish)
                "
                @click="cameraInput?.click()"
              >
                <Camera :size="19" />拍照
              </button>
              <button
                type="button"
                class="button composer-upload-button"
                aria-label="相册"
                :disabled="
                  pending ||
                  organizedPhotos.length >= 6 ||
                  Boolean(writing.local.value?.pendingPublish)
                "
                @click="fileInput?.click()"
              >
                <LoaderCircle
                  v-if="uploading"
                  :size="18"
                  class="spinner"
                  aria-hidden="true"
                /><ImagePlus v-else :size="19" aria-hidden="true" /><span>{{
                  uploading ? '暂存中…' : '相册'
                }}</span
                ><span class="composer-photo-count" aria-hidden="true"
                  >{{ images.length + writing.photos.value.length }}/6</span
                >
              </button>
            </nav>
            <label class="field"
              ><span class="field-label">发到哪里</span
              ><AppSelect v-model="scope" class="composer-destination" :disabled="editing || pending">
                <option v-if="missingCircle" :value="scope" disabled>
                  原圈子已不可用，请重新选择
                </option>
                <option
                  v-for="circle in availableCircles"
                  :key="circle.id"
                  :value="String(circle.id)"
                  :disabled="circle.status === 'ARCHIVED'"
                >
                  {{ circle.name }}{{ circle.status === 'ARCHIVED' ? '（已归档）' : '' }}
                </option>
                <option value="self">我的私密空间 · 仅自己</option>
              </AppSelect></label
            >
            <p v-if="kind === 'MEMORY'" class="field-hint composer-collaboration-hint">
              {{
                scope === 'self'
                  ? '现在只有你能看到。选择圈子后，圈友才能补充；不会自动发送邀请。'
                  : '发布到所选圈子后，圈友可以从记录详情补充自己的片段。'
              }}
            </p>
            <label v-if="kind === 'MEMORY'" class="field"
              ><span class="field-label">{{
                kind === 'MEMORY' ? '给这件事起个名字' : '标题（可以不写）'
              }}</span
              ><input
                v-model="title"
                class="input"
                maxlength="100"
                :required="kind === 'MEMORY'"
                placeholder="比如：一个说走就走的周末"
            /></label>
            <details
              ref="detailsPanel"
              class="composer-options"
              :open="showDetails"
              @toggle="toggleDetails"
              @keydown="optionKeyboard($event, 'details')"
            >
              <summary ref="detailsTrigger" :aria-expanded="showDetails" :aria-controls="detailsId">
                <span>更多选项 · 标题、一起写与整理</span>
                <span class="composer-option-state" aria-hidden="true"
                  >{{ showDetails ? '收起' : '展开' }}<ChevronDown :size="15"
                /></span>
              </summary>
              <div :id="detailsId" class="composer-option-body">
                <label v-if="kind === 'NOTE'" class="field"
                  ><span class="field-label">标题（可以不写）</span
                  ><input
                    v-model="title"
                    class="input"
                    maxlength="100"
                    placeholder="比如：一个说走就走的周末"
                /></label>
                <div class="type-picker">
                  <button
                    type="button"
                    :disabled="editing || pending"
                    :class="{ selected: kind === 'NOTE' }"
                    :aria-pressed="kind === 'NOTE'"
                    @click="kind = 'NOTE'"
                  >
                    <PenLine :size="15" />自己先记</button
                  ><button
                    type="button"
                    :disabled="editing || pending"
                    :class="{ selected: kind === 'MEMORY' }"
                    :aria-pressed="kind === 'MEMORY'"
                    @click="kind = 'MEMORY'"
                  >
                    <Users :size="15" />邀请圈友一起写
                  </button>
                </div>
                <MemoryTemplatePicker
                  v-if="kind === 'MEMORY'"
                  :model-value="body"
                  :user-id="auth.user?.id ?? 0"
                  :reset-key="templateResetKey"
                  :disabled="textLocked || Boolean(writing.local.value?.pendingPublish)"
                  :template-mode="templateMode"
                  :has-title="Boolean(title.trim())"
                  @update:model-value="body = $event"
                  @title="title = $event"
                  @mode="setTemplateMode"
                />
                <MentionPicker
                  v-model="mentionUserIds"
                  :circle-id="scope === 'self' ? undefined : Number(scope)"
                  :disabled="pending"
                />
                <SmartOrganization
                  v-if="space.composer && ready"
                  :key="'smart-' + editorGeneration"
                  :source="{ title, body, occurredOn, timeLabel, location }"
                  :photos="organizedPhotos"
                  :pending-photos="writing.photos.value"
                  :disabled="pending || Boolean(writing.local.value?.pendingPublish)"
                  @body="body = $event"
                  @date="
                    (value) => {
                      occurredOn = value
                      showExtras = true
                    }
                  "
                  @location="
                    (value) => {
                      location = value
                      showExtras = true
                    }
                  "
                />
                <button type="button" class="button composer-option-close" @click="collapseDetails">
                  <ChevronUp :size="15" aria-hidden="true" />收起更多选项
                </button>
              </div>
            </details>
            <PhotoOrganizer
              v-if="space.composer && ready"
              :key="editorGeneration"
              :model-value="organizedPhotos"
              :disabled="pending || Boolean(writing.local.value?.pendingPublish)"
              @update:model-value="organizePhotos"
              @removed="rememberRemovedPhoto"
              @restoring="restoreRemovedPhoto"
              @expired="removedPhotoActions.delete($event.id)"
            />
            <fieldset v-if="organizedPhotos.length" :disabled="pending" class="composer-fields">
              <PhotoLightEdit
                v-if="organizedPhotos.length"
                ref="photoEditor"
                :key="editorGeneration"
                :photos="organizedPhotos"
                :source-files="sourcePhotoFiles"
                :disabled="pending || Boolean(writing.local.value?.pendingPublish)"
                :save="applyPhotoEdit"
                @dirty="photoEditDirty = $event"
                @processing="photoEditProcessing = $event"
              />
            </fieldset>
            <section
              v-show="uploading || images.length || writing.photos.value.length"
              class="composer-attachments"
              aria-label="记录照片"
            >
              <div class="composer-attachment-tools">
                <input
                  ref="fileInput"
                  type="file"
                  class="hidden"
                  :accept="IMAGE_ACCEPT"
                  multiple
                  :disabled="pending || organizedPhotos.length >= 6"
                  aria-label="从相册选择照片"
                  @change="upload"
                />
                <input
                  ref="cameraInput"
                  type="file"
                  class="hidden"
                  accept="image/*"
                  capture="environment"
                  aria-label="拍摄照片"
                  :disabled="pending || organizedPhotos.length >= 6"
                  @change="upload"
                />
              </div>
              <p
                v-if="uploading || images.length || writing.photos.value.length"
                class="composer-photo-hint"
                role="status"
                aria-live="polite"
              >
                {{
                  uploading
                    ? '正在处理并暂存照片，可以继续编辑标题和正文…'
                    : '照片会自动处理，无需自己压缩。最多可选 6 张。'
                }}
              </p>
              <button
                v-if="needsPhotoReview"
                type="button"
                class="button button-primary mt-2"
                :disabled="pending"
                @click="photoPreviewOpen = !photoPreviewOpen"
              >
                {{ photoPreviewOpen ? '收起照片导入预览' : '检查照片导入预览' }}
              </button>
              <fieldset
                v-if="needsPhotoReview && photoPreviewOpen"
                :disabled="pending"
                class="paper-panel mt-3 p-4 space-y-4 min-w-0"
                role="region"
                aria-label="照片导入预览"
              >
                <div>
                  <h3 class="font-semibold">导入预览 · {{ organizedPhotos.length }} 张照片</h3>
                  <p class="field-hint">
                    确认照片、记录日期和可见范围后，照片才会随草稿保存或发布。
                  </p>
                </div>
                <ol class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <li
                    v-for="(photo, index) in organizedPhotos"
                    :key="photo.id"
                    class="rounded-xl border border-[var(--theme-line)] p-3 space-y-2"
                  >
                    <img
                      v-if="photo.url"
                      :src="photo.url"
                      :alt="'第 ' + (index + 1) + ' 张照片预览'"
                      class="w-full max-h-52 object-contain rounded-lg bg-[var(--theme-surface-soft)]"
                    />
                    <p class="font-medium">
                      第 {{ index + 1 }} 张 ·
                      {{
                        writing.photos.value.find((item) => item.id === photo.id)?.name ??
                        '已上传照片'
                      }}
                    </p>
                    <p v-if="writing.local.value?.captureDates?.[photo.id]" class="field-hint">
                      发现拍摄日期：{{ writing.local.value.captureDates[photo.id] }}（仅供参考）
                      <button type="button" class="text-link" @click="adoptCaptureDate(photo.id)">
                        采用为记录日期
                      </button>
                    </p>
                    <p v-else class="field-hint">未发现拍摄日期；可手动填写记录日期。</p>
                  </li>
                </ol>
                <div class="space-y-2">
                  <p>记录日期：{{ occurredOn || '尚未填写' }} · 保存范围：{{ scopeLabel }}</p>
                  <label class="flex items-start gap-2"
                    ><input v-model="reviewPrivacy" type="checkbox" />我已核对私密空间 /
                    圈子范围。</label
                  >
                  <label class="flex items-start gap-2"
                    ><input
                      v-model="reviewDate"
                      type="checkbox"
                    />我已核对记录日期；拍摄日期仅作为参考。</label
                  >
                  <label class="flex items-start gap-2"
                    ><input v-model="reviewOrder" type="checkbox" />我已核对照片内容与顺序。</label
                  >
                  <button
                    type="button"
                    class="button button-primary"
                    :disabled="pending || !reviewPrivacy || !reviewDate || !reviewOrder"
                    @click="confirmPhotoReview"
                  >
                    确认照片预览
                  </button>
                  <p v-if="photoReviewConfirmed" class="field-hint" role="status">
                    照片预览已确认；若再修改日期、可见范围或顺序，需要重新核对。
                  </p>
                </div>
              </fieldset>
            </section>
            <section class="composer-extra-section" @keydown="optionKeyboard($event, 'extras')">
              <button
                ref="extrasTrigger"
                type="button"
                class="composer-extra-trigger"
                :disabled="pending"
                :aria-expanded="showExtras"
                :aria-controls="extrasId"
                @click="showExtras = !showExtras"
              >
                <CalendarDays :size="16" aria-hidden="true" />
                <span class="composer-option-copy"
                  >日期、地点与链接<small v-if="extraCount">已填写 {{ extraCount }} 项</small></span
                >
                <span class="composer-option-state" aria-hidden="true"
                  >{{ showExtras ? '收起' : '展开' }}<ChevronDown :size="15"
                /></span>
              </button>
              <fieldset
                v-if="showExtras"
                :id="extrasId"
                :disabled="pending"
                class="composer-extra-fields space-y-3 min-w-0"
              >
                <p class="field-hint">可以只填一项；收起后已填内容会保留。</p>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label class="field"
                    ><span class="field-label flex items-center gap-1"
                      ><CalendarDays :size="12" />事情发生的日期</span
                    ><input type="date" class="input" v-model="occurredOn" /></label
                  ><label class="field"
                    ><span class="field-label">或模糊的时间</span
                    ><input v-model="timeLabel" class="input" placeholder="某个夏天" maxlength="50"
                  /></label>
                </div>
                <label class="field"
                  ><span class="field-label flex items-center gap-1"
                    ><MapPin :size="12" />地点（自愿填写）</span
                  ><input
                    v-model="location"
                    class="input"
                    maxlength="80"
                    placeholder="不需要精确地址" /></label
                ><label class="field"
                  ><span class="field-label flex items-center gap-1"
                    ><Link2 :size="12" />一起看过的链接</span
                  ><input
                    v-model="linkUrl"
                    class="input"
                    type="url"
                    maxlength="2000"
                    placeholder="https://…"
                /></label>
                <button type="button" class="button composer-option-close" @click="collapseExtras">
                  <ChevronUp :size="15" aria-hidden="true" />收起日期、地点与链接
                </button>
              </fieldset>
            </section>
          </fieldset>
          <SaveFeedback :state="saveState" />
          <fieldset ref="preflightArea" :disabled="pending" class="min-w-0">
            <PublishPreflight :review="preflight" :editing="editing" @private="scope = 'self'" />
          </fieldset>
          <p v-if="error" class="error-text" role="alert">{{ error }}</p>
        </fieldset>
      </div>
      <div class="modal-footer composer-actions">
        <div class="composer-action-status">
          <span class="composer-footer-scope field-hint flex items-center gap-1.5"
            ><LockKeyhole :size="12" />{{ scopeLabel }}</span
          >
          <span v-if="!editing && (autosaving || draft)" class="field-hint" aria-live="polite">{{
            autosaving
              ? '正在保存草稿…'
              : writing.conflict.value
                ? '草稿存在版本冲突'
                : writing.local.value?.dirty
                  ? '草稿有未同步修改'
                  : '草稿已保存'
          }}</span>
          <span
            v-if="cloudSaveTime"
            class="field-hint"
            data-cloud-saved-at
            :title="cloudSaveFullTime || undefined"
            aria-live="polite"
          >
            最后云端保存：{{ cloudSaveTime }}
          </span>
          <span
            v-if="localSaveTime"
            class="field-hint"
            data-local-saved-at
            :title="localSaveFullTime || undefined"
            aria-live="polite"
          >
            最后本机暂存：{{ localSaveTime }}
          </span>
        </div>
        <div class="composer-action-buttons">
          <button
            v-if="!editing"
            type="button"
            class="button"
            :disabled="
              !ready ||
              pending ||
              !photoReviewConfirmed ||
              Boolean(writing.local.value?.pendingPublish) ||
              (!draft && !hasContent)
            "
            @click="saveDraft"
          >
            <FilePenLine :size="14" />{{ saveState.label('保存草稿') }}</button
          ><button
            type="submit"
            class="button button-primary"
            :disabled="
              !ready ||
              pending ||
              !photoReviewConfirmed ||
              !writing.online.value ||
              writing.conflict.value ||
              preflight.checking.value ||
              (preflight.open.value &&
                preflight.current.value &&
                preflight.needsAudience.value &&
                !preflight.approved.value)
            "
          >
            <LoaderCircle v-if="busy || preflight.checking.value" :size="14" class="spinner" /><Save
              v-else-if="editing"
              :size="14"
            /><Send v-else :size="14" />{{
              preflight.checking.value
                ? '正在检查…'
                : busy
                  ? '保存中'
                  : writing.local.value?.pendingPublish
                    ? '确认上次发布'
                    : editing
                      ? saveState.label('保存修改')
                      : preflight.needsAudience.value && preflight.open.value
                        ? '确认发布'
                        : '发布'
            }}
          </button>
        </div>
      </div>
    </form>
  </BaseModal>
</template>
