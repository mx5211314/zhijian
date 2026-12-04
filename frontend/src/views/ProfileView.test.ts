import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import ProfileView from './ProfileView.vue'

const mocks = vi.hoisted(() => ({
  feed: vi.fn(),
  updateProfile: vi.fn(),
  upload: vi.fn(),
  prepareImageUpload: vi.fn(),
  changed: vi.fn(),
  message: vi.fn(),
  ask: vi.fn(),
  openComposer: vi.fn(),
  routerPush: vi.fn(),
  circles: [] as { id: number }[],
  auth: { user: { displayName: '阿寻', bio: '日常', avatarColor: 'sage', avatarUrl: '/avatar' } },
}))
vi.mock('../stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('../stores/space', () => ({
  useSpaceStore: () => ({ refreshKey: 0, changed: mocks.changed, message: mocks.message, circles: mocks.circles, openComposer: mocks.openComposer }),
}))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
vi.mock('../stores/notice', () => ({
  useNoticeStore: () => ({ canManage: false, reset: vi.fn() }),
}))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ push: mocks.routerPush }) }))
vi.mock('../lib/api', () => ({
  api: mocks,
  errorMessage: (cause: unknown) => (cause instanceof Error ? cause.message : String(cause)),
}))
vi.mock('../lib/image-upload', () => ({
  IMAGE_ACCEPT: 'image/*',
  prepareImageUpload: mocks.prepareImageUpload,
}))
vi.mock('/images/forest.jpg', () => ({ default: '/images/forest.jpg' }))
vi.mock('../components/BaseModal.vue', () => ({ default: {} }))
vi.mock('../components/PostCard.vue', () => ({ default: {} }))

type State = {
  personalTab: Ref<'all' | 'memories' | 'photos'>
  personalEmpty: Ref<{ title: string; text: string; action: string }>
  startPersonalRecord: () => void
  edit: Ref<boolean>
  busy: Ref<boolean>
  name: Ref<string>
  bio: Ref<string>
  color: Ref<string>
  error: Ref<string>
  loadError: Ref<string>
  posts: Ref<{ id: number }[]>
  cursor: Ref<number | undefined>
  retryMore: Ref<boolean>
  hasUnsavedChanges: Ref<boolean>
  avatarMode: Ref<'photo' | 'text'>
  previewUrl: Ref<string | undefined>
  photo: Ref<File | undefined>
  load: (more?: boolean) => Promise<void>
  save: () => Promise<void>
  closeEdit: () => Promise<void>
  restoreTextAvatar: () => void
  usePhotoAvatar: () => void
  choosePhoto: (event: Event) => Promise<void>
}

const unmounts: (() => void)[] = []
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
function setup() {
  // 用内存渲染器执行真实组件 setup，不创建 DOM 或启动浏览器。
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = ProfileView.setup!({}, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return state
}
async function openEditor() {
  const state = setup()
  state.edit.value = true
  await nextTick()
  return state
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocks.circles.length = 0
  mocks.auth.user = reactive({
    displayName: '阿寻',
    bio: '日常',
    avatarColor: 'sage',
    avatarUrl: '/avatar',
  })
  mocks.feed.mockResolvedValue({ items: [], nextCursor: undefined })
  mocks.updateProfile.mockResolvedValue(mocks.auth.user)
  mocks.ask.mockReset().mockResolvedValue(false)
  vi.stubGlobal('window', { confirm: vi.fn().mockReturnValue(false) })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('个人资料交互回归', () => {
  it('切换标签与离开页面取消旧列表请求，避免继续占用内容加载连接', async () => {
    const state = setup()
    await nextTick()
    const initial = mocks.feed.mock.calls.at(-1)![1] as AbortSignal
    state.personalTab.value = 'photos'
    await nextTick()
    expect(initial.aborted).toBe(true)
    const photos = mocks.feed.mock.calls.at(-1)![1] as AbortSignal
    unmounts.at(-1)!()
    expect(photos.aborted).toBe(true)
  })
  it('按当前标签说明空结果，照片与共同回忆不误称从未记录', async () => {
    const state = setup()
    expect(state.personalEmpty.value.title).toBe('你还没留下第一件小事')
    state.startPersonalRecord()
    expect(mocks.openComposer).toHaveBeenLastCalledWith('NOTE', 'self')
    state.personalTab.value = 'photos'
    expect(state.personalEmpty.value.title).toBe('还没有带照片的记录')
    expect(state.personalEmpty.value.action).toBe('写一条图文记录')
    state.startPersonalRecord()
    expect(mocks.openComposer).toHaveBeenLastCalledWith('NOTE', 'self')
    state.personalTab.value = 'memories'
    expect(state.personalEmpty.value.title).toBe('还没有共同回忆')
    state.startPersonalRecord()
    expect(mocks.routerPush).toHaveBeenCalledWith('/circles')
    mocks.circles.push({ id: 7 })
    state.startPersonalRecord()
    expect(mocks.openComposer).toHaveBeenLastCalledWith('MEMORY', 7)
    await nextTick()
    expect(mocks.feed).toHaveBeenLastCalledWith({ scope: 'mine', cursor: undefined, kind: 'MEMORY' }, expect.any(AbortSignal))
  })
  it('旧请求失败不能覆盖新请求结果，分页失败保留旧页并记录重试模式', async () => {
    const state = setup()
    await nextTick()
    const old = deferred<{ items: { id: number }[]; nextCursor: number }>()
    mocks.feed.mockReturnValueOnce(old.promise)
    const oldLoad = state.load()
    mocks.feed.mockResolvedValueOnce({ items: [{ id: 1 }], nextCursor: 7 })
    await state.load()
    old.reject(new Error('旧错误'))
    await oldLoad
    expect(state.loadError.value).toBe('')
    expect(state.posts.value).toEqual([{ id: 1 }])
    mocks.feed.mockRejectedValueOnce(new Error('下一页失败'))
    await state.load(true)
    expect(state.loadError.value).toBe('下一页失败')
    expect(state.retryMore.value).toBe(true)
    expect(state.posts.value).toEqual([{ id: 1 }])
    mocks.feed.mockResolvedValueOnce({ items: [{ id: 2 }], nextCursor: undefined })
    await state.load(state.retryMore.value)
    expect(mocks.feed).toHaveBeenLastCalledWith({ scope: 'mine', cursor: 7 }, expect.any(AbortSignal))
    expect(state.posts.value).toEqual([{ id: 1 }, { id: 2 }])
    expect(state.loadError.value).toBe('')
  })

  it('纯空白昵称在上传前拒绝，保存昵称先 trim', async () => {
    const state = await openEditor()
    state.name.value = '   '
    await state.save()
    expect(state.error.value).toContain('昵称不能为空')
    expect(mocks.upload).not.toHaveBeenCalled()
    expect(mocks.updateProfile).not.toHaveBeenCalled()
    expect(state.busy.value).toBe(false)
    state.name.value = '  新昵称  '
    await state.save()
    expect(mocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: '新昵称' }),
    )
    expect(state.edit.value).toBe(false)
    expect(window.confirm).not.toHaveBeenCalled()
  })

  it.each(['name', 'bio', 'color'] as const)('%s 修改后取消可保留或确认放弃', async (field) => {
    const state = await openEditor()
    expect(state.hasUnsavedChanges.value).toBe(false)
    state[field].value = field === 'color' ? 'peach' : '修改后'
    await state.closeEdit()
    expect(mocks.ask).toHaveBeenCalledOnce()
    expect(state.edit.value).toBe(true)
    mocks.ask.mockResolvedValueOnce(true)
    await state.closeEdit()
    await nextTick()
    expect(state.edit.value).toBe(false)
    state.edit.value = true
    await nextTick()
    expect(state.hasUnsavedChanges.value).toBe(false)
  })

  it('移除照片也视为未保存修改；无修改关闭不确认', async () => {
    const state = await openEditor()
    await state.closeEdit()
    expect(window.confirm).not.toHaveBeenCalled()
    await nextTick()
    state.edit.value = true
    await nextTick()
    state.restoreTextAvatar()
    expect(state.hasUnsavedChanges.value).toBe(true)
    await state.closeEdit()
    expect(state.edit.value).toBe(true)
    expect(mocks.ask).toHaveBeenCalledOnce()
  })

  it('照片处理和保存期间不能关闭，所选照片纳入未保存确认', async () => {
    const state = await openEditor()
    const file = new File(['photo'], 'photo.png', { type: 'image/png' })
    const prepared = deferred<File>()
    mocks.prepareImageUpload.mockReturnValueOnce(prepared.promise)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const choosing = state.choosePhoto({
      target: { files: [file], value: 'photo.png' },
    } as unknown as Event)
    expect(state.busy.value).toBe(true)
    await state.closeEdit()
    expect(state.edit.value).toBe(true)
    expect(window.confirm).not.toHaveBeenCalled()
    prepared.resolve(file)
    await choosing
    expect(state.hasUnsavedChanges.value).toBe(true)
    await state.closeEdit()
    expect(mocks.ask).toHaveBeenCalledOnce()
    const upload = deferred<{ id: string }>()
    mocks.upload.mockReturnValueOnce(upload.promise)
    const saving = state.save()
    await state.closeEdit()
    expect(state.edit.value).toBe(true)
    expect(mocks.ask).toHaveBeenCalledOnce()
    upload.resolve({ id: 'media-1' })
    await saving
    expect(mocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ avatar: { mediaId: 'media-1' } }),
    )
    expect(state.edit.value).toBe(false)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo')
  })

  it('已保存照片默认进入照片模式，切换文字再切回不制造修改', async () => {
    const state = await openEditor()
    expect(state.avatarMode.value).toBe('photo')
    expect(state.previewUrl.value).toBe('/avatar')
    state.restoreTextAvatar()
    expect(state.previewUrl.value).toBeUndefined()
    expect(state.hasUnsavedChanges.value).toBe(true)
    state.usePhotoAvatar()
    expect(state.previewUrl.value).toBe('/avatar')
    expect(state.hasUnsavedChanges.value).toBe(false)
    await state.closeEdit()
    expect(mocks.ask).not.toHaveBeenCalled()
    expect(mocks.updateProfile).not.toHaveBeenCalled()
  })

  it('文字头像不重复请求清除，空照片模式拒绝保存', async () => {
    mocks.auth.user.avatarUrl = ''
    const state = await openEditor()
    expect(state.avatarMode.value).toBe('text')
    state.usePhotoAvatar()
    await state.save()
    expect(state.error.value).toContain('请先选择一张照片')
    expect(mocks.upload).not.toHaveBeenCalled()
    expect(mocks.updateProfile).not.toHaveBeenCalled()
    state.restoreTextAvatar()
    await state.save()
    expect(mocks.updateProfile.mock.calls[0]![0]).not.toHaveProperty('avatar')
  })

  it('恢复文字头像只在保存时清除已保存照片', async () => {
    const state = await openEditor()
    state.restoreTextAvatar()
    expect(mocks.updateProfile).not.toHaveBeenCalled()
    await state.save()
    expect(mocks.upload).not.toHaveBeenCalled()
    expect(mocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ avatar: { mediaId: null } }),
    )
    expect(window.confirm).not.toHaveBeenCalled()
  })

  it('选图失败保留原头像，取消文件选择不触发错误', async () => {
    const state = await openEditor()
    mocks.prepareImageUpload.mockRejectedValueOnce(new Error('无法读取图片'))
    const file = new File(['bad'], '错误.png', { type: 'image/png' })
    await state.choosePhoto({ target: { files: [file], value: '错误.png' } } as unknown as Event)
    expect(state.previewUrl.value).toBe('/avatar')
    expect(state.hasUnsavedChanges.value).toBe(false)
    expect(state.error.value).toContain('错误.png')
    expect(state.busy.value).toBe(false)
    await state.choosePhoto({ target: { files: [], value: '' } } as unknown as Event)
    expect(mocks.prepareImageUpload).toHaveBeenCalledOnce()
  })

  it('保存失败保留照片，重试复用上传结果', async () => {
    const state = await openEditor()
    const file = new File(['photo'], 'photo.png', { type: 'image/png' })
    mocks.prepareImageUpload.mockResolvedValueOnce(file)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:retry')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    await state.choosePhoto({ target: { files: [file], value: '' } } as unknown as Event)
    mocks.upload.mockResolvedValueOnce({ id: 'uploaded-once' })
    mocks.updateProfile.mockRejectedValueOnce(new Error('保存失败'))
    await state.save()
    expect(state.edit.value).toBe(true)
    expect(state.previewUrl.value).toBe('blob:retry')
    expect(state.error.value).toBe('保存失败')
    await state.save()
    expect(mocks.upload).toHaveBeenCalledOnce()
    expect(mocks.updateProfile).toHaveBeenLastCalledWith(
      expect.objectContaining({ avatar: { mediaId: 'uploaded-once' } }),
    )
  })

  it('照片处理完成前卸载不会再创建临时 URL', async () => {
    const state = await openEditor()
    const prepared = deferred<File>()
    const file = new File(['photo'], 'photo.png', { type: 'image/png' })
    const createUrl = vi.spyOn(URL, 'createObjectURL')
    mocks.prepareImageUpload.mockReturnValueOnce(prepared.promise)
    const choosing = state.choosePhoto({ target: { files: [file], value: '' } } as unknown as Event)
    unmounts.splice(0).forEach((unmount) => unmount())
    prepared.resolve(file)
    await choosing
    expect(createUrl).not.toHaveBeenCalled()
  })
})
