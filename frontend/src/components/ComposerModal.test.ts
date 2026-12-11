import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ssrContextKey, type Ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import ComposerModal from './ComposerModal.vue'
import { useSpaceStore } from '../stores/space'
import type { useLocalWriting } from '../composables/use-local-writing'
import type { LocalDraft } from '../lib/local-drafts'
import type { usePublishPreflight } from '../composables/use-publish-preflight'
import type { Draft, DraftInput, Media } from '../types'
import { DRAFT_REVISION_EVENT } from '../lib/draft-autosave'

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  refreshCsrf: vi.fn(),
  upload: vi.fn(),
  createDraft: vi.fn(),
  saveDraft: vi.fn(),
  draft: vi.fn(),
  post: vi.fn(),
  publishDraft: vi.fn(),
  editPost: vi.fn(),
  circles: vi.fn(),
  notifications: vi.fn(),
  archivedCircles: vi.fn(),
  drafts: vi.fn(),
  prepare: vi.fn(),
  inspectPhoto: vi.fn(),
  saveLocalDraft: vi.fn(),
  journalDraft: vi.fn(),
  listLocalDrafts: vi.fn(),
  removeLocalDraft: vi.fn(),
}))
vi.mock('../lib/api', () => ({
  api: mocks,
  refreshCsrf: mocks.refreshCsrf,
  errorMessage: (cause: Error) => cause.message,
}))
vi.mock('../lib/image-upload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/image-upload')>()),
  IMAGE_ACCEPT: 'image/png',
  inspectImage: () => ({ type: 'image/png', width: 40, height: 28 }),
  inspectPhotoImport: mocks.inspectPhoto,
  prepareImageUpload: mocks.prepare,
}))
vi.mock('../lib/local-drafts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/local-drafts')>()),
  writingOwner: () => ({ id: 1, grant: 'test-grant' }),
  saveLocalDraft: mocks.saveLocalDraft,
  journalDraft: mocks.journalDraft,
  listLocalDrafts: mocks.listLocalDrafts,
  removeLocalDraft: mocks.removeLocalDraft,
  registerLocalEditor: () => () => {},
}))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
vi.mock('./MentionPicker.vue', () => ({ default: {} }))
vi.mock('./PhotoOrganizer.vue', () => ({ default: {} }))
vi.mock('./PhotoLightEdit.vue', () => ({ default: {} }))

type State = {
  scope: Ref<string>
  kind: Ref<'NOTE' | 'MEMORY'>
  preflight: ReturnType<typeof usePublishPreflight>
  title: Ref<string>
  body: Ref<string>
  textLocked: Ref<boolean>
  error: Ref<string>
  ready: Ref<boolean>
  images: Ref<Media[]>
  organizedPhotos: Ref<Media[]>
  organizePhotos: (images: Media[]) => void
  rememberRemovedPhoto: (image: Media) => void
  restoreRemovedPhoto: (image: Media) => void
  removedPhotoActions: Map<string, () => void>
  autosaving: Ref<boolean>
  uploading: Ref<boolean>
  draft: Ref<Draft | undefined>
  writing: ReturnType<typeof useLocalWriting>
  autosaveSilently: () => Promise<void>
  saveState: { dirty: Ref<boolean>; status: Ref<string> }
  publish: () => Promise<void>
  upload: (event: Event) => Promise<void>
  applyPhotoEdit: (result: {
    original: Media
    file: File
    width: number
    height: number
  }) => Promise<boolean>
  reviewPrivacy: Ref<boolean>
  reviewDate: Ref<boolean>
  reviewOrder: Ref<boolean>
  confirmPhotoReview: () => void
  photoReviewConfirmed: Ref<boolean>
}
const renderer = createRenderer<object, object>({
  patchProp: () => {},
  insert: () => {},
  remove: () => {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText: () => {},
  setElementText: () => {},
  parentNode: () => null,
  nextSibling: () => null,
})
const unmounts: (() => void)[] = []
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (cause: Error) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}
function draft(id: number, body = '这份草稿的正文'): Draft {
  return {
    id,
    revision: 0,
    kind: 'NOTE',
    visibility: 'SELF',
    circleName: '仅自己',
    title: '草稿' + id,
    body,
    timeLabel: '',
    location: '',
    linkUrl: '',
    images: [],
    createdAt: '2026-11-26T01:00:00Z',
    updatedAt: '2026-11-26T01:00:00Z',
    canPublish: true,
  }
}
async function settle() {
  for (let i = 0; i < 40; i++) {
    await Promise.resolve()
    await nextTick()
  }
}
function setup() {
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = ComposerModal.setup!({}, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  const space = useSpaceStore()
  return {
    state,
    space,
    async open(source: Draft) {
      space.openDraft(source)
      await settle()
      expect(state.ready.value).toBe(true)
    },
  }
}
function files(...items: File[]): Event {
  return { target: { files: items, value: 'selected' } } as unknown as Event
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  setActivePinia(createPinia())
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('navigator', { onLine: true })
  mocks.me.mockResolvedValue({ id: 1 })
  mocks.refreshCsrf.mockResolvedValue(undefined)
  mocks.saveLocalDraft.mockResolvedValue(undefined)
  mocks.removeLocalDraft.mockResolvedValue(undefined)
  mocks.listLocalDrafts.mockResolvedValue([])
  mocks.drafts.mockResolvedValue([])
  mocks.prepare.mockImplementation(async (file: File) => file)
  mocks.inspectPhoto.mockResolvedValue({})
  mocks.draft.mockImplementation(async (id: number) => draft(id))
  mocks.saveDraft.mockImplementation(async (id: number, input: DraftInput) => ({
    ...draft(id),
    ...input,
    revision: input.revision + 1,
    images: [],
  }))
  for (const read of [mocks.circles, mocks.notifications, mocks.archivedCircles])
    read.mockResolvedValue([])
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('写作请求跨草稿会话隔离', () => {
  it('云端发布成功但本机清理失败时保留会话，同一个幂等键可继续确认', async () => {
    const { state, space, open } = setup()
    vi.spyOn(space, 'changed').mockResolvedValue(undefined)
    await open(draft(1))
    mocks.publishDraft.mockResolvedValue({ id: 91 })
    mocks.removeLocalDraft.mockRejectedValueOnce(new Error('本机清理被中断'))

    await state.publish()

    expect(state.error.value).toBe('本机清理被中断')
    expect(space.composer).toBe(true)
    expect(state.writing.local.value?.pendingPublish).toMatchObject({ draftId: 1, revision: 0 })
    const pending = { ...state.writing.local.value!.pendingPublish! }
    expect(mocks.publishDraft).toHaveBeenCalledWith(1, 0, pending.key)

    await state.publish()

    expect(mocks.publishDraft.mock.calls).toEqual([
      [1, 0, pending.key],
      [1, 0, pending.key],
    ])
    expect(mocks.removeLocalDraft).toHaveBeenCalledTimes(2)
    expect(state.writing.local.value).toBeUndefined()
    expect(space.composer).toBe(false)
  })

  it('旧草稿清理完成不能清空期间打开的新草稿', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const removed = deferred<void>()
    mocks.removeLocalDraft.mockImplementationOnce(() => removed.promise)
    const clearing = state.writing.discard()
    await settle()
    await open(draft(2, '清理期间打开的新草稿'))
    const currentId = state.writing.local.value!.id
    removed.resolve()
    await clearing
    expect(state.writing.local.value?.id).toBe(currentId)
    expect(state.writing.local.value?.remoteId).toBe(2)
    expect(state.body.value).toBe('清理期间打开的新草稿')
  })

  it('无圈子上下文的普通记录默认私密，无标题一次点击发布', async () => {
    const { state, space } = setup()
    vi.spyOn(space, 'changed').mockResolvedValue(undefined)
    mocks.createDraft.mockImplementation(async (input) => ({ ...draft(9), ...input }))
    mocks.publishDraft.mockResolvedValue({ id: 91 })
    space.circles = [{ id: 1, name: '朋友', status: 'ACTIVE' }] as typeof space.circles
    space.openComposer()
    await settle()
    expect(state.scope.value).toBe('self')
    state.body.value = '私密记录'
    await state.publish()
    expect(mocks.publishDraft).toHaveBeenCalledOnce()
    expect(mocks.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({ title: '', visibility: 'SELF' }),
      expect.any(String),
    )
    expect(mocks.drafts).not.toHaveBeenCalled()
    expect(space.composer).toBe(false)
  })

  it('迟到的圈子列表不取消私密检查，检查中重复点击只发布一次', async () => {
    const { state, space } = setup()
    vi.spyOn(space, 'changed').mockResolvedValue(undefined)
    mocks.createDraft.mockImplementation(async (input) => ({ ...draft(9), ...input }))
    mocks.publishDraft.mockResolvedValue({ id: 91 })
    space.openComposer()
    await settle()
    state.body.value = '刚打开首页就写的私密内容'
    const identity = deferred<{ id: number }>()
    mocks.me.mockReturnValueOnce(identity.promise)
    const checking = state.publish()
    await settle()
    await state.publish()
    space.circles = [{ id: 1, name: '迟到的圈子', status: 'ACTIVE' }] as typeof space.circles
    identity.resolve({ id: 1 })
    await checking
    expect(mocks.publishDraft).toHaveBeenCalledOnce()
    expect(space.composer).toBe(false)
  })

  it('原范围圈内草稿一次发布，私密草稿扩大范围需明确确认且切换后作废', async () => {
    const { state, space, open } = setup()
    space.circles = [{ id: 1, name: '周末朋友', status: 'ACTIVE' }] as typeof space.circles
    await open({ ...draft(1), visibility: 'CIRCLE', circleId: 1 })
    await state.preflight.review()
    expect(state.preflight.needsAudience.value).toBe(false)
    expect(state.preflight.approved.value).toBe(true)
    await open(draft(2))
    state.scope.value = '1'
    await state.publish()
    expect(state.preflight.audience.value).toContain('周末朋友')
    expect(state.preflight.needsAudience.value).toBe(true)
    expect(state.preflight.approved.value).toBe(false)
    state.preflight.acceptedAudience.value = true
    expect(state.preflight.approved.value).toBe(true)
    state.scope.value = 'self'
    expect(state.preflight.approved.value).toBe(false)
    await state.preflight.review()
    expect(state.preflight.approved.value).toBe(true)
    expect(mocks.publishDraft).not.toHaveBeenCalled()
  })

  it('圈内检查只跟踪所选圈子，无关刷新不取消确认，改名归档或失权仍取消', async () => {
    const { state, space, open } = setup()
    const selected = { id: 1, name: '周末朋友', status: 'ACTIVE' }
    space.circles = [selected] as typeof space.circles
    await open({ ...draft(1), visibility: 'CIRCLE', circleId: 1 })
    await state.preflight.review()
    state.preflight.acceptedAudience.value = true
    expect(state.preflight.approved.value).toBe(true)
    space.circles = [
      selected,
      { id: 2, name: '另一个圈子', status: 'ACTIVE' },
    ] as typeof space.circles
    expect(state.preflight.approved.value).toBe(true)
    space.circles = [{ ...selected, name: '已改名' }] as typeof space.circles
    expect(state.preflight.approved.value).toBe(false)
    await state.preflight.review()
    state.preflight.acceptedAudience.value = true
    space.circles = [{ ...selected, status: 'ARCHIVED' }] as typeof space.circles
    expect(state.preflight.approved.value).toBe(false)
    expect(state.preflight.blockers.value.length).toBeGreaterThan(0)
    space.circles = [selected] as typeof space.circles
    await state.preflight.review()
    state.preflight.acceptedAudience.value = true
    space.circles = []
    expect(state.preflight.approved.value).toBe(false)
    expect(state.preflight.blockers.value.length).toBeGreaterThan(0)
  })

  it('普通发布不依赖其他草稿列表，身份检查失败可重试', async () => {
    const { state, open } = setup()
    await open(draft(1))
    mocks.drafts.mockRejectedValue(new Error('与当前发布无关的草稿列表失败'))
    mocks.me.mockRejectedValueOnce(new Error('网络中断'))
    await state.publish()
    expect(state.preflight.error.value).toContain('网络中断')
    expect(state.preflight.approved.value).toBe(false)
    await state.preflight.review()
    expect(state.preflight.approved.value).toBe(true)
    expect(mocks.drafts).not.toHaveBeenCalled()
  })

  it('旧草稿检查返回不能影响新编辑会话或触发发布', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const old = deferred<{ id: number }>()
    mocks.me.mockReturnValueOnce(old.promise)
    const publishing = state.publish()
    await settle()
    await open(draft(2))
    old.resolve({ id: 1 })
    await publishing
    expect(state.preflight.open.value).toBe(false)
    expect(mocks.publishDraft).not.toHaveBeenCalled()
  })

  it('标题或正文变化时检查失效，上传中不能再次发布', async () => {
    const { state, open } = setup()
    await open(draft(1))
    await state.preflight.review()
    expect(state.preflight.approved.value).toBe(true)
    state.title.value = ''
    expect(state.preflight.approved.value).toBe(false)
    state.uploading.value = true
    await state.publish()
    expect(state.error.value).toContain('正在处理或上传')
    expect(mocks.publishDraft).not.toHaveBeenCalled()
  })

  it('检查发现登录账号改变时不读取成成功状态', async () => {
    const { state, open } = setup()
    await open(draft(1))
    mocks.me.mockResolvedValue({ id: 2 })
    await state.publish()
    expect(state.preflight.error.value).toContain('写作身份已改变')
    expect(state.preflight.approved.value).toBe(false)
    expect(mocks.publishDraft).not.toHaveBeenCalled()
  })

  it.each(['title', 'body'] as const)(
    '慢上传期间清空 %s 时，在最终提交前再次拦截',
    async (field) => {
      const { state, open } = setup()
      await open({ ...draft(1), kind: 'MEMORY' })
      await state.writing.addPhoto(new File(['photo'], '慢照片.png', { type: 'image/png' }))
      await nextTick()
      state.reviewPrivacy.value = state.reviewDate.value = state.reviewOrder.value = true
      state.confirmPhotoReview()
      await settle()
      await state.preflight.review()
      const photo = deferred<Media>(),
        started = deferred<void>()
      mocks.upload.mockImplementationOnce(() => {
        started.resolve()
        return photo.promise
      })
      const publishing = state.publish()
      await started.promise
      state[field].value = '   '
      photo.resolve({ id: 'photo', url: '/api/media/photo', width: 40, height: 28 })
      await publishing
      expect(mocks.publishDraft).not.toHaveBeenCalled()
      expect(state.error.value).toContain(field === 'title' ? '需要标题' : '正文还没有填写')
      expect(state.writing.local.value).toBeDefined()
    },
  )

  it('输入停止 1.2 秒才保存，继续输入会重新防抖，未修改打开不保存', async () => {
    const { state, open } = setup()
    await open(draft(1))
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.saveDraft).not.toHaveBeenCalled()
    state.body.value = '第一句'
    await nextTick()
    await vi.advanceTimersByTimeAsync(1000)
    state.body.value = '最后一句'
    await nextTick()
    await vi.advanceTimersByTimeAsync(1199)
    expect(mocks.saveDraft).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await settle()
    expect(mocks.saveDraft).toHaveBeenCalledExactlyOnceWith(
      1,
      expect.objectContaining({ body: '最后一句' }),
    )
    await vi.advanceTimersByTimeAsync(3000)
    expect(mocks.saveDraft).toHaveBeenCalledOnce()
  })

  it('自动保存慢响应不吞掉新输入，使用新 revision 再保存且不重复创建', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const pending = deferred<Draft>(),
      started = deferred<void>()
    mocks.saveDraft.mockImplementationOnce(() => {
      started.resolve()
      return pending.promise
    })
    state.body.value = '已提交内容'
    const saving = state.autosaveSilently()
    await started.promise
    state.body.value = '请求期间继续输入'
    await settle()
    expect(state.textLocked.value).toBe(false)
    pending.resolve({ ...draft(1, '已提交内容'), revision: 1 })
    await saving
    expect(state.saveState.dirty.value).toBe(true)
    expect(state.writing.local.value?.dirty).toBe(true)
    expect(state.body.value).toBe('请求期间继续输入')
    await vi.advanceTimersByTimeAsync(1200)
    await settle()
    expect(mocks.saveDraft).toHaveBeenNthCalledWith(
      2,
      1,
      expect.objectContaining({ body: '请求期间继续输入', revision: 1 }),
    )
    expect(state.saveState.dirty.value).toBe(false)
    expect(mocks.createDraft).not.toHaveBeenCalled()
  })

  it('首次慢创建期间继续输入只创建一次，后续保存使用草稿 id', async () => {
    const { state, space } = setup()
    space.openComposer()
    await settle()
    const pending = deferred<Draft>(),
      started = deferred<void>()
    mocks.createDraft.mockImplementationOnce(() => {
      started.resolve()
      return pending.promise
    })
    state.body.value = '创建正文'
    const saving = state.autosaveSilently()
    await started.promise
    state.body.value = '创建期间补写'
    await settle()
    pending.resolve({ ...draft(9, '创建正文'), title: '' })
    await saving
    await vi.advanceTimersByTimeAsync(1200)
    await settle()
    expect(mocks.createDraft).toHaveBeenCalledOnce()
    expect(mocks.saveDraft).toHaveBeenCalledWith(
      9,
      expect.objectContaining({ body: '创建期间补写', revision: 0 }),
    )
  })

  it('保存失败保留最后本机输入，不伪造云端保存时间或循环重试', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const previous = state.writing.lastCloudSavedAt.value
    mocks.saveDraft.mockRejectedValueOnce(new Error('网络断开'))
    state.body.value = '尚未同步的最后一句'
    await vi.advanceTimersByTimeAsync(1200)
    await settle()
    expect(state.writing.lastCloudSavedAt.value).toBe(previous)
    expect(state.writing.lastLocalSavedAt.value).toBeGreaterThan(0)
    expect(state.writing.local.value?.content.body).toBe('尚未同步的最后一句')
    expect(state.saveState.status.value).toBe('failed')
    await vi.advanceTimersByTimeAsync(5000)
    expect(mocks.saveDraft).toHaveBeenCalledOnce()
  })

  it('离线输入立即本机暂存，恢复连接仅提示用户同步', async () => {
    const { state, open } = setup()
    await open(draft(1))
    vi.stubGlobal('navigator', { onLine: false })
    window.dispatchEvent(new Event('offline'))
    state.body.value = '断网后最后的文字'
    await settle()
    expect(mocks.journalDraft).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ body: '断网后最后的文字' }) }),
      expect.anything(),
    )
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.saveDraft).not.toHaveBeenCalled()
    vi.stubGlobal('navigator', { onLine: true })
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.saveDraft).not.toHaveBeenCalled()
    expect(state.writing.status.value).toContain('网络已恢复')
  })

  it('另一标签页通知及时检测冲突，保留输入并暂停自动保存', async () => {
    const { state, open } = setup()
    await open(draft(1))
    state.body.value = '本标签页内容'
    mocks.draft.mockResolvedValue({ ...draft(1, '另一标签页内容'), revision: 1 })
    const event = new Event('storage')
    Object.assign(event, {
      key: DRAFT_REVISION_EVENT,
      newValue: JSON.stringify({ ownerId: 1, kind: 'draft', remoteId: 1, revision: 1 }),
    })
    window.dispatchEvent(event)
    await settle()
    expect(state.writing.conflict.value).toBe(true)
    expect(state.body.value).toBe('本标签页内容')
    await vi.advanceTimersByTimeAsync(1500)
    expect(mocks.saveDraft).not.toHaveBeenCalled()
    await state.writing.chooseLocal()
    await vi.advanceTimersByTimeAsync(1500)
    expect(mocks.saveDraft).not.toHaveBeenCalled()
    await state.autosaveSilently()
    expect(mocks.saveDraft).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ revision: 1, body: '本标签页内容' }),
    )
  })

  it('无修改落盘不改变实际编辑时间，输入才更新排序时间', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const before = state.writing.local.value!.updatedAt
    await vi.advanceTimersByTimeAsync(500)
    await state.writing.flush()
    expect(state.writing.local.value!.updatedAt).toBe(before)
    state.body.value = '实际编辑'
    await settle()
    const edited = state.writing.local.value!.updatedAt
    expect(edited).toBeGreaterThan(before)
    await state.writing.flush()
    expect(state.writing.local.value!.updatedAt).toBe(edited)
  })

  it('保存响应未返回时聚焦检查延后，不把自己的新修订误判为冲突', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const pending = deferred<Draft>(),
      started = deferred<void>()
    mocks.saveDraft.mockImplementationOnce(() => {
      started.resolve()
      return pending.promise
    })
    state.body.value = '本次保存的正文'
    const saving = state.autosaveSilently()
    await started.promise
    const saved = { ...draft(1, '本次保存的正文'), revision: 1 }
    mocks.draft.mockResolvedValue(saved)
    window.dispatchEvent(new Event('focus'))
    await settle()
    expect(mocks.draft).not.toHaveBeenCalled()
    pending.resolve(saved)
    await saving
    await settle()
    expect(mocks.draft).toHaveBeenCalledOnce()
    expect(state.writing.conflict.value).toBe(false)
    expect(state.writing.local.value?.revision).toBe(1)
  })

  it('恢复同一份本机草稿先写独立副本再移除原件，写失败不删原件', async () => {
    const { state, space, open } = setup()
    await open(draft(1))
    state.body.value = '待恢复的正文'
    await settle()
    const recovered = { ...state.writing.local.value!, id: 'shared-local-draft' }
    mocks.listLocalDrafts.mockResolvedValueOnce([recovered])
    mocks.saveLocalDraft.mockClear()
    mocks.removeLocalDraft.mockClear()
    space.openDraft({ ...draft(1), localDraftId: recovered.id })
    await settle()
    expect(state.body.value).toBe('待恢复的正文')
    expect(state.writing.local.value!.id).not.toBe(recovered.id)
    expect(mocks.saveLocalDraft).toHaveBeenCalledWith(
      expect.objectContaining({ id: state.writing.local.value!.id }),
      expect.anything(),
    )
    expect(mocks.saveLocalDraft.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.removeLocalDraft.mock.invocationCallOrder[0]!,
    )
    mocks.listLocalDrafts.mockResolvedValueOnce([recovered])
    mocks.saveLocalDraft.mockRejectedValueOnce(new Error('本机空间不足'))
    mocks.removeLocalDraft.mockClear()
    space.openDraft({ ...draft(1), localDraftId: recovered.id })
    await settle()
    expect(state.error.value).toBe('本机空间不足')
    expect(mocks.removeLocalDraft).not.toHaveBeenCalled()
  })

  it('窗口聚焦检查新版本且忽略其他账号的标签页通知', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const event = new Event('storage')
    Object.assign(event, {
      key: DRAFT_REVISION_EVENT,
      newValue: JSON.stringify({ ownerId: 2, kind: 'draft', remoteId: 1, revision: 1 }),
    })
    window.dispatchEvent(event)
    await settle()
    expect(mocks.draft).not.toHaveBeenCalled()
    mocks.draft.mockResolvedValueOnce({ ...draft(1, '聚焦时发现新版'), revision: 1 })
    window.dispatchEvent(new Event('focus'))
    await settle()
    expect(state.writing.conflict.value).toBe(true)
    expect(state.writing.remote.value?.body).toBe('聚焦时发现新版')
    expect(state.body.value).toBe('这份草稿的正文')
  })

  it('恢复副本已暂存时，旧副本清理失败仍能继续编辑和保存', async () => {
    const { state, space, open } = setup()
    await open(draft(1))
    state.body.value = '已经保存到本机的恢复内容'
    await state.writing.flush()
    const recovered = { ...state.writing.local.value!, id: 'recover-cleanup-failure' }
    mocks.listLocalDrafts.mockResolvedValueOnce([recovered])
    mocks.removeLocalDraft.mockRejectedValueOnce(new Error('本机草稿清理未完成，请重试。'))

    space.openDraft({ ...draft(1), localDraftId: recovered.id })
    await settle()

    expect(state.ready.value).toBe(true)
    expect(state.body.value).toBe('已经保存到本机的恢复内容')
    expect(state.writing.local.value?.id).not.toBe(recovered.id)
    state.body.value = '恢复完成后继续输入的内容'
    await state.writing.flush()
    expect((mocks.saveLocalDraft.mock.calls.at(-1)![0] as LocalDraft).content.body).toBe(
      '恢复完成后继续输入的内容',
    )
  })

  it('旧照片检查暂存失败不能覆盖新草稿的错误和检查状态', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const pending = deferred<void>()
    vi.spyOn(state.writing, 'confirmPhotoReview').mockImplementationOnce(() => pending.promise)
    state.reviewPrivacy.value = state.reviewDate.value = state.reviewOrder.value = true
    state.confirmPhotoReview()
    await open(draft(2, '新打开的草稿'))

    pending.reject(new Error('上一份草稿的存储失败'))
    await settle()

    expect(state.error.value).toBe('')
    expect(state.ready.value).toBe(true)
    expect(state.body.value).toBe('新打开的草稿')
  })

  it('同一草稿再次确认成功后，旧照片检查失败不会撤销新确认', async () => {
    const { state, open } = setup()
    await open(draft(1))
    await state.writing.addPhoto(new File(['photo'], '检查照片.png', { type: 'image/png' }))
    await settle()
    const pending = deferred<void>()
    vi.spyOn(state.writing, 'confirmPhotoReview').mockImplementationOnce(() => pending.promise)
    state.reviewPrivacy.value = state.reviewDate.value = state.reviewOrder.value = true
    state.confirmPhotoReview()
    state.confirmPhotoReview()
    await settle()
    expect(state.photoReviewConfirmed.value).toBe(true)

    pending.reject(new Error('旧检查暂存失败'))
    await settle()

    expect(state.error.value).toBe('')
    expect(state.photoReviewConfirmed.value).toBe(true)
  })

  it('当前照片检查暂存失败仍提示错误，并允许重新确认', async () => {
    const { state, open } = setup()
    await open(draft(1))
    await state.writing.addPhoto(new File(['photo'], '检查失败.png', { type: 'image/png' }))
    await settle()
    vi.spyOn(state.writing, 'confirmPhotoReview').mockRejectedValueOnce(
      new Error('当前检查暂存失败'),
    )
    state.reviewPrivacy.value = state.reviewDate.value = state.reviewOrder.value = true
    state.confirmPhotoReview()
    await settle()
    expect(state.error.value).toBe('当前检查暂存失败')
    expect(state.photoReviewConfirmed.value).toBe(false)

    state.confirmPhotoReview()
    await settle()
    expect(state.photoReviewConfirmed.value).toBe(true)
    expect(state.error.value).toBe('')
  })

  it('移除后恢复本机照片，保留 Blob、说明、拍摄日期和原顺序', async () => {
    const { state, open } = setup()
    await open(draft(1))
    await state.writing.addPhoto(
      new File(['原图'], '本机照片.png', { type: 'image/png' }),
      '2026-01-02',
    )
    await settle()
    const original = state.writing.photos.value[0]!
    const image = { ...state.organizedPhotos.value[0]!, caption: '照片说明' }
    state.organizePhotos([image])
    state.rememberRemovedPhoto(image)
    state.organizePhotos([])
    await settle()
    expect(state.writing.photos.value).toEqual([])
    state.restoreRemovedPhoto(image)
    state.organizePhotos([image])
    await settle()
    expect(state.writing.photos.value[0]?.file).toBe(original.file)
    expect(state.writing.photos.value[0]?.caption).toBe('照片说明')
    expect(state.writing.local.value?.captureDates?.[image.id]).toBe('2026-01-02')
    expect(state.writing.local.value?.photoOrder).toEqual([image.id])
  })

  it('上传照片恢复不会丢失，新草稿不能恢复旧照片', async () => {
    const { state, open } = setup()
    const image: Media = {
      id: 'uploaded',
      url: '/api/media/uploaded',
      width: 1,
      height: 1,
      caption: '原说明',
    }
    await open({ ...draft(1), images: [image] })
    state.rememberRemovedPhoto(image)
    state.organizePhotos([])
    await state.writing.flush()
    state.restoreRemovedPhoto(image)
    state.organizePhotos([image])
    expect(state.images.value).toEqual([image])
    state.rememberRemovedPhoto(image)
    state.organizePhotos([])
    await state.writing.flush()
    const staleRestore = state.removedPhotoActions.get(image.id)!
    await open(draft(2))
    state.restoreRemovedPhoto(image)
    staleRestore()
    expect(state.images.value).toEqual([])
    expect(state.writing.photos.value).toEqual([])
  })

  it('慢上传与自动保存期间可以修改标题和正文，最终草稿保存已提交输入', async () => {
    const { state, open } = setup()
    await open(draft(1))
    await state.writing.addPhoto(new File(['photo'], '慢照片.png', { type: 'image/png' }))
    const photo = deferred<Media>(),
      started = deferred<void>()
    const saved = deferred<Draft>(),
      savingStarted = deferred<void>()
    mocks.upload.mockImplementationOnce(() => {
      started.resolve()
      return photo.promise
    })
    mocks.saveDraft.mockImplementationOnce(() => {
      savingStarted.resolve()
      return saved.promise
    })
    const saving = state.autosaveSilently()
    await started.promise
    expect(state.writing.uploadingPhotos.value).toBe(true)
    expect(state.textLocked.value).toBe(false)
    state.title.value = '上传中改过的标题'
    state.body.value = '上传期间继续补写的正文'
    await nextTick()
    photo.resolve({ id: 'uploaded-photo', url: '/api/media/uploaded-photo', width: 40, height: 28 })
    await savingStarted.promise
    expect(state.textLocked.value).toBe(false)
    expect(mocks.saveDraft).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        title: '上传中改过的标题',
        body: '上传期间继续补写的正文',
        mediaIds: ['uploaded-photo'],
      }),
    )
    saved.resolve({
      ...draft(1, state.body.value),
      title: state.title.value,
      revision: 1,
      images: [{ id: 'uploaded-photo', url: '/api/media/uploaded-photo', width: 40, height: 28 }],
    })
    await saving
    expect(state.body.value).toBe('上传期间继续补写的正文')
    expect(state.writing.local.value?.content.title).toBe('上传中改过的标题')
    expect(state.textLocked.value).toBe(false)
    expect(state.saveState.dirty.value).toBe(false)
    expect(state.saveState.status.value).toBe('saved')
  })

  it('发布时慢上传仍可编辑，最终发布使用最新正文并保留照片顺序', async () => {
    const { state, space, open } = setup()
    vi.spyOn(space, 'changed').mockResolvedValue(undefined)
    await open(draft(1))
    await state.writing.addPhoto(new File(['first'], '第一张.png', { type: 'image/png' }))
    await state.writing.addPhoto(new File(['second'], '第二张.png', { type: 'image/png' }))
    await nextTick()
    state.reviewPrivacy.value = state.reviewDate.value = state.reviewOrder.value = true
    state.confirmPhotoReview()
    await settle()
    expect(state.error.value).toBe('')
    const photo = deferred<Media>(),
      started = deferred<void>()
    mocks.upload.mockImplementationOnce(() => {
      started.resolve()
      return photo.promise
    })
    mocks.upload.mockResolvedValueOnce({
      id: 'second',
      url: '/api/media/second',
      width: 30,
      height: 20,
    })
    mocks.publishDraft.mockResolvedValueOnce({ id: 91 })
    await state.preflight.review()
    const publishing = state.publish()
    await settle()
    expect(state.error.value).toBe('')
    expect(mocks.upload).toHaveBeenCalledOnce()
    await started.promise
    expect(state.textLocked.value).toBe(false)
    expect(state.ready.value).toBe(true)
    state.title.value = '上传中更新发布标题'
    state.body.value = '这句话是在点击发布后、照片上传时写的。'
    photo.resolve({ id: 'first', url: '/api/media/first', width: 30, height: 20 })
    await settle()
    expect(mocks.upload).toHaveBeenCalledTimes(2)
    expect(mocks.saveDraft).toHaveBeenCalledOnce()
    expect(mocks.publishDraft).toHaveBeenCalledOnce()
    await publishing
    expect(mocks.saveDraft).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        title: '上传中更新发布标题',
        body: '这句话是在点击发布后、照片上传时写的。',
        mediaIds: ['first', 'second'],
      }),
    )
    expect(mocks.publishDraft).toHaveBeenCalledOnce()
    expect(space.composer).toBe(false)
  })

  it('上传失败保留期间修改的文字和本机照片，并解锁后续重试', async () => {
    const { state, open } = setup()
    await open(draft(1))
    await state.writing.addPhoto(new File(['photo'], '失败照片.png', { type: 'image/png' }))
    const photo = deferred<Media>(),
      started = deferred<void>()
    mocks.upload.mockImplementationOnce(() => {
      started.resolve()
      return photo.promise
    })
    const saving = state.autosaveSilently()
    await started.promise
    state.title.value = '网络中断前的新标题'
    state.body.value = '网络中断前继续写的正文'
    await nextTick()
    photo.reject(new Error('上传网络中断'))
    await saving
    expect(state.writing.local.value?.content).toMatchObject({
      title: '网络中断前的新标题',
      body: '网络中断前继续写的正文',
    })
    expect(state.writing.photos.value).toHaveLength(1)
    expect(state.error.value).toBe('上传网络中断')
    expect(state.writing.uploadingPhotos.value).toBe(false)
    expect(state.textLocked.value).toBe(false)
    expect(mocks.saveDraft).not.toHaveBeenCalled()
  })

  it('确认轻编辑会在原照片位置替换附件，不会追加成第三张', async () => {
    const { state, open } = setup()
    const first: Media = {
      id: 'first-photo',
      url: '/api/media/first-photo',
      width: 80,
      height: 60,
      caption: '第一张说明',
    }
    const second: Media = {
      id: 'second-photo',
      url: '/api/media/second-photo',
      width: 70,
      height: 50,
      caption: '第二张说明',
    }
    await open({ ...draft(1), images: [first, second] })

    await state.applyPhotoEdit({
      original: first,
      file: new File(['edited'], '编辑结果.png', { type: 'image/png' }),
      width: 40,
      height: 30,
    })

    expect(state.images.value.map((image) => image.id)).toEqual(['second-photo'])
    expect(state.writing.photos.value).toHaveLength(1)
    const replacement = state.writing.photos.value[0]!
    expect(replacement).toMatchObject({ name: '编辑结果.png', caption: '第一张说明' })
    expect(state.writing.local.value?.photoOrder).toEqual([replacement.id, 'second-photo'])
    expect(state.writing.local.value?.content.mediaIds).toEqual(['second-photo'])
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it('轻编辑暂存失败保留原附件和期间文字，可再次确认同一照片', async () => {
    const { state, open } = setup()
    const image: Media = {
      id: 'original',
      url: '/api/media/original',
      width: 80,
      height: 60,
      caption: '原说明',
    }
    await open({ ...draft(1), images: [image] })
    const edited = {
      original: image,
      file: new File(['edited'], '编辑.png', { type: 'image/png' }),
      width: 40,
      height: 30,
    }
    const stored = deferred<void>()
    mocks.saveLocalDraft.mockImplementationOnce(() => stored.promise)
    const replacing = state.applyPhotoEdit(edited)
    await settle()
    state.body.value = '暂存等待时仍然写下的正文'
    stored.reject(new Error('本机空间不足'))
    expect(await replacing).toBe(false)
    expect(state.images.value).toEqual([image])
    expect(state.writing.photos.value).toHaveLength(0)
    expect(state.organizedPhotos.value.map((item) => item.id)).toEqual(['original'])
    expect(state.body.value).toBe('暂存等待时仍然写下的正文')
    expect(state.error.value).toBe('本机空间不足')
    await settle()
    const persisted = mocks.saveLocalDraft.mock.calls.at(-1)![0] as LocalDraft
    expect(persisted.photos).toHaveLength(0)
    expect(persisted.images).toEqual([image])
    expect(persisted.content.body).toBe('暂存等待时仍然写下的正文')
    expect(await state.applyPhotoEdit(edited)).toBe(true)
    expect(state.writing.photos.value).toHaveLength(1)
    expect(state.images.value).toHaveLength(0)
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it('新照片暂存失败撤回未保存预览，保留已有照片和期间文字，并可重新导入', async () => {
    const { state, open } = setup()
    const remote: Media = {
      id: 'cloud-photo',
      url: '/api/media/cloud-photo',
      width: 80,
      height: 60,
    }
    await open({ ...draft(1), images: [remote] })
    await state.writing.addPhoto(
      new File(['kept'], '已有照片.png', { type: 'image/png' }),
      '2026-12-08',
      'kept-fingerprint',
    )
    const kept = state.organizedPhotos.value.find((photo) => photo.id !== remote.id)!
    state.organizePhotos([{ ...kept, caption: '已有说明' }, remote])
    await settle()
    const previous = state.writing.local.value!
    const imported = new File(['retry'], '待重试照片.png', { type: 'image/png' })
    mocks.inspectPhoto.mockResolvedValue({
      fingerprint: 'retry-fingerprint',
      captureDate: '2026-12-09',
    })
    const stored = deferred<void>()
    mocks.saveLocalDraft.mockImplementationOnce(() => stored.promise)
    const importing = state.upload(files(imported))
    await settle()
    expect(state.writing.photos.value).toHaveLength(2)
    state.body.value = '照片暂存等待时继续输入的正文'
    await settle()
    stored.reject(new Error('本机保存被中断'))
    await importing
    await settle()

    expect(state.error.value).toContain('无法导入「待重试照片.png」：本机保存被中断')
    expect(state.writing.photos.value).toEqual(previous.photos)
    expect(state.images.value).toEqual([remote])
    expect(state.writing.local.value?.photoOrder).toEqual(previous.photoOrder)
    expect(state.writing.local.value?.captureDates).toEqual(previous.captureDates)
    expect(state.body.value).toBe('照片暂存等待时继续输入的正文')
    const persisted = mocks.saveLocalDraft.mock.calls.at(-1)![0] as LocalDraft
    expect(persisted.photos).toEqual(previous.photos)
    expect(persisted.content.body).toBe(state.body.value)
    expect(state.uploading.value).toBe(false)

    await state.upload(files(imported))
    expect(state.error.value).toBe('')
    expect(state.writing.photos.value).toHaveLength(2)
    expect(state.writing.photos.value[1]?.name).toBe(imported.name)
    expect(state.writing.status.value).toContain('照片已暂存在本机')
  })

  it('批量导入的第一次暂存失败不能将同批后续文件误判为重复', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const imported = new File(['retry'], '同一张照片.png', { type: 'image/png' })
    mocks.inspectPhoto.mockResolvedValue({ fingerprint: 'same-photo' })
    mocks.saveLocalDraft.mockRejectedValueOnce(new Error('本机保存被中断'))

    await state.upload(files(imported, imported))

    expect(mocks.prepare).toHaveBeenCalledTimes(2)
    expect(state.writing.photos.value).toHaveLength(1)
    expect(state.error.value).toContain('本机保存被中断')
    expect(state.error.value).not.toContain('已跳过完全相同的照片')
  })

  it('旧照片导入暂存失败不能回退新草稿或覆盖其错误', async () => {
    const { state, space, open } = setup()
    await open(draft(1))
    const stored = deferred<void>()
    mocks.saveLocalDraft.mockImplementationOnce(() => stored.promise)
    const importing = state.upload(files(new File(['old'], '旧导入.png', { type: 'image/png' })))
    await settle()
    space.openDraft(draft(2, '新草稿正文'))
    await settle()
    stored.reject(new Error('旧照片保存被中断'))
    await importing
    await settle()
    expect(state.ready.value).toBe(true)
    expect(state.writing.local.value?.remoteId).toBe(2)
    expect(state.writing.photos.value).toEqual([])
    expect(state.body.value).toBe('新草稿正文')
    expect(state.error.value).toBe('')
    expect(state.uploading.value).toBe(false)
  })

  it('旧上传返回后不能把照片或错误带进新草稿', async () => {
    const { state, open } = setup()
    await open(draft(1))
    await state.writing.addPhoto(new File(['photo'], '旧照片.png', { type: 'image/png' }))
    const pending = deferred<Media>(),
      started = deferred<void>()
    mocks.upload.mockImplementationOnce(() => {
      started.resolve()
      return pending.promise
    })
    const saving = state.autosaveSilently()
    await started.promise
    await open(draft(2, '新草稿正文'))
    pending.resolve({ id: 'old-image', url: '/api/media/old-image', width: 40, height: 28 })
    await saving
    expect(state.body.value).toBe('新草稿正文')
    expect(state.images.value).toEqual([])
    expect(state.writing.photos.value).toEqual([])
    expect(state.writing.local.value?.remoteId).toBe(2)
    expect(state.error.value).toBe('')
    expect(mocks.saveDraft).not.toHaveBeenCalled()
  })

  it.each(['成功', '失败'])(
    '旧保存%s不能覆盖新草稿，也不能结束新保存的忙碌状态',
    async (outcome) => {
      const { state, open } = setup()
      await open(draft(1))
      const old = deferred<Draft>(),
        oldStarted = deferred<void>()
      mocks.saveDraft.mockImplementationOnce(() => {
        oldStarted.resolve()
        return old.promise
      })
      state.body.value = '旧草稿修改'
      const savingOld = state.autosaveSilently()
      await oldStarted.promise
      await open(draft(2, '新草稿正文'))
      const current = deferred<Draft>(),
        currentStarted = deferred<void>()
      mocks.saveDraft.mockImplementationOnce(() => {
        currentStarted.resolve()
        return current.promise
      })
      state.body.value = '新草稿继续写'
      const savingCurrent = state.autosaveSilently()
      await currentStarted.promise
      if (outcome === '成功') old.resolve({ ...draft(1, '旧草稿修改'), revision: 1 })
      else old.reject(new Error('旧请求网络中断'))
      await savingOld
      expect(state.body.value).toBe('新草稿继续写')
      expect(state.draft.value?.id).toBe(2)
      expect(state.autosaving.value).toBe(true)
      expect(state.error.value).toBe('')
      current.resolve({ ...draft(2, '新草稿继续写'), revision: 1 })
      await savingCurrent
      expect(state.autosaving.value).toBe(false)
      expect(state.writing.local.value?.revision).toBe(1)
    },
  )

  it('旧发布响应不能关闭后来打开的草稿', async () => {
    const { state, space, open } = setup()
    await open(draft(1))
    const pending = deferred<object>(),
      started = deferred<void>()
    mocks.publishDraft.mockImplementationOnce(() => {
      started.resolve()
      return pending.promise
    })
    await state.preflight.review()
    const publishing = state.publish()
    await started.promise
    await open(draft(2, '发布期间打开的新草稿'))
    pending.resolve({ id: 99 })
    await publishing
    expect(space.composer).toBe(true)
    expect(state.body.value).toBe('发布期间打开的新草稿')
    expect(state.writing.local.value?.remoteId).toBe(2)
    expect(state.error.value).toBe('')
    expect(mocks.removeLocalDraft).not.toHaveBeenCalled()
  })

  it('切换草稿会停止旧批次照片，并保留新批次的忙碌状态', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const old = deferred<File>(),
      oldStarted = deferred<void>()
    mocks.prepare.mockImplementationOnce(() => {
      oldStarted.resolve()
      return old.promise
    })
    const oldUpload = state.upload(
      files(new File(['old'], '旧一.png'), new File(['old'], '旧二.png')),
    )
    await oldStarted.promise
    await open(draft(2, '新照片所属草稿'))
    const current = deferred<File>(),
      currentStarted = deferred<void>()
    mocks.prepare.mockImplementationOnce(() => {
      currentStarted.resolve()
      return current.promise
    })
    const currentUpload = state.upload(files(new File(['new'], '新照片.png')))
    await currentStarted.promise
    old.reject(new Error('旧照片处理失败'))
    await oldUpload
    expect(mocks.prepare).toHaveBeenCalledTimes(2)
    expect(state.uploading.value).toBe(true)
    expect(state.error.value).toBe('')
    current.resolve(new File(['new'], '新照片.png', { type: 'image/png' }))
    await currentUpload
    expect(state.uploading.value).toBe(false)
    expect(state.writing.photos.value.map((photo) => photo.name)).toEqual(['新照片.png'])
  })

  it('批次内相同文件只暂存一次，并把拍摄日期作为可确认线索保存', async () => {
    const { state, open } = setup()
    await open(draft(1))
    const first = new File(['same'], '第一张.png', { type: 'image/png' })
    const duplicate = new File(['same'], '重复副本.png', { type: 'image/png' })
    mocks.inspectPhoto.mockResolvedValue({ captureDate: '2020-05-06', fingerprint: 'same-digest' })

    await state.upload(files(first, duplicate))

    expect(state.writing.photos.value).toHaveLength(1)
    expect(state.writing.photos.value[0]).toMatchObject({
      name: '第一张.png',
      captureDate: '2020-05-06',
      fingerprint: 'same-digest',
    })
    expect(state.error.value).toContain('已跳过完全相同的照片：重复副本.png')
  })

  it('旧恢复请求迟到不能重置新草稿或显示旧错误', async () => {
    const { state, space, open } = setup()
    const pending = deferred<LocalDraft[]>(),
      started = deferred<void>()
    mocks.listLocalDrafts.mockImplementationOnce(() => {
      started.resolve()
      return pending.promise
    })
    space.openDraft({ ...draft(1), localDraftId: 'old-local' })
    await started.promise
    await open(draft(2, '恢复期间打开的新草稿'))
    pending.resolve([])
    await settle()
    expect(state.body.value).toBe('恢复期间打开的新草稿')
    expect(state.ready.value).toBe(true)
    expect(state.error.value).toBe('')
  })
})
