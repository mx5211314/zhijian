import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CircleFiles from './CircleFiles.vue'
import type { FilePage, LibraryDetail, LibraryFile } from '../lib/file-library'
const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  detail: vi.fn(),
  create: vi.fn(),
  version: vi.fn(),
  edit: vi.fn(),
  remove: vi.fn(),
  download: vi.fn(),
  ask: vi.fn(),
  space: { postId: undefined as number | undefined },
}))
vi.mock('../lib/api', () => ({ errorMessage: (error: Error) => error.message }))
vi.mock('../lib/file-library', async () => {
  const actual = await vi.importActual<typeof import('../lib/file-library')>('../lib/file-library')
  return { ...actual, fileLibrary: mocks }
})
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => mocks.space }))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
vi.mock('./LibraryReferencePicker.vue', () => ({ default: {} }))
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
interface State {
  items: Ref<LibraryFile[]>
  emptyCollapsed: Ref<boolean>
  cursor: Ref<number | undefined>
  detail: Ref<LibraryDetail | undefined>
  error: Ref<string>
  category: Ref<string>
  search: Ref<string>
  editor: Ref<string | undefined>
  pending: Ref<unknown>
  formError: Ref<string>
  title: Ref<string>
  note: Ref<string>
  uploadFile: Ref<File | undefined>
  load(more?: boolean): Promise<void>
  open(id: number): Promise<void>
  start(mode: 'create' | 'edit' | 'version', file?: LibraryFile): void
  submit(): Promise<void>
}
const unmounts: (() => void)[] = []
function mount(extra = {}) {
  const props = reactive({ circleId: 1, archived: false, ...extra })
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = CircleFiles.setup!(
        props as never,
        { expose: () => {}, emit: vi.fn() } as never,
      ) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return { state, props }
}
function row(id: number, circleId = 1): LibraryFile {
  return {
    id,
    circleId,
    creatorId: 1,
    title: '资料' + id,
    category: 'REFERENCE',
    description: '',
    currentVersion: 1,
    revision: 0,
    filename: '资料.txt',
    size: 15,
    contentType: 'text/plain',
    updatedAt: '2026-11-26T00:00:00Z',
    note: '',
    canManage: true,
  }
}
function deferred<T>() {
  let resolve!: (data: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
async function flush() {
  for (let i = 0; i < 6; i++) await nextTick()
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({ items: [row(1)], nextCursor: 1 })
  mocks.detail.mockResolvedValue({ file: row(1), versions: [] })
  mocks.ask.mockResolvedValue(true)
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.useRealTimers()
})
it('紧凑资料区只在确认空列表时收起，错误或有文件时保持展开', async () => {
  mocks.list.mockResolvedValueOnce({ items: [], nextCursor: undefined })
  const { state } = mount({ compact: true, collapseEmpty: true })
  await flush()
  expect(state.emptyCollapsed.value).toBe(true)

  mocks.list.mockRejectedValueOnce(new Error('暂时无法读取资料'))
  await state.load()
  expect(state.error.value).toBe('暂时无法读取资料')
  expect(state.emptyCollapsed.value).toBe(false)

  mocks.list.mockResolvedValueOnce({ items: [row(2)], nextCursor: undefined })
  await state.load()
  expect(state.items.value.map((item) => item.id)).toEqual([2])
  expect(state.emptyCollapsed.value).toBe(false)
})
it('切圈后丢弃旧圈子的迟到列表和详情', async () => {
  const old = deferred<FilePage>(),
    oldDetail = deferred<LibraryDetail>()
  mocks.list.mockReturnValueOnce(old.promise)
  mocks.detail.mockReturnValueOnce(oldDetail.promise)
  const { state, props } = mount()
  void state.open(8)
  props.circleId = 2
  await flush()
  mocks.list.mockResolvedValue({ items: [row(2, 2)] })
  await state.load()
  old.resolve({ items: [row(99)], nextCursor: 99 })
  oldDetail.resolve({ file: row(99), versions: [] })
  await flush()
  expect(state.items.value.map((item) => item.id)).toEqual([2])
  expect(state.detail.value).toBeUndefined()
})
it('翻页失败保留内容和游标，401、403、404 权限丢失清空', async () => {
  const { state } = mount()
  await flush()
  mocks.list.mockRejectedValueOnce(new Error('网络断开'))
  await state.load(true)
  expect(state.items.value.map((item) => item.id)).toEqual([1])
  expect(state.cursor.value).toBe(1)
  for (const status of [401, 403, 404]) {
    mocks.list.mockRejectedValueOnce(
      new AxiosError('已无权限', 'ERR_BAD_RESPONSE', undefined, undefined, {
        status,
        data: {},
        statusText: '',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
      }),
    )
    await state.load(true)
    expect(state.items.value).toEqual([])
    expect(state.cursor.value).toBeUndefined()
    mocks.list.mockResolvedValueOnce({ items: [row(1)], nextCursor: 1 })
    await state.load()
  }
})
it('筛选变更立即清空结果并阻止旧请求回写', async () => {
  vi.useFakeTimers()
  const old = deferred<FilePage>()
  const { state } = mount()
  await flush()
  mocks.list.mockReturnValueOnce(old.promise)
  void state.load(true)
  state.category.value = 'GUIDE'
  await flush()
  expect(state.items.value).toEqual([])
  old.resolve({ items: [row(99)] })
  await flush()
  expect(state.items.value).toEqual([])
  mocks.list.mockResolvedValueOnce({ items: [row(5)] })
  await vi.advanceTimersByTimeAsync(260)
  await flush()
  expect(state.items.value[0]?.id).toBe(5)
})
it('新版缺少说明时阻止提交', async () => {
  const { state } = mount()
  await flush()
  state.start('version', row(1))
  state.uploadFile.value = new File(['新内容'], '资料.txt')
  await state.submit()
  expect(mocks.version).not.toHaveBeenCalled()
  expect(state.formError.value).toContain('说明')
})
it('不确定的上传重试使用相同请求编号和原始内容', async () => {
  const { state } = mount()
  await flush()
  state.start('create')
  state.title.value = '初始标题'
  state.uploadFile.value = new File(['初版'], '资料.txt')
  mocks.create.mockRejectedValueOnce(new AxiosError('断线', 'ERR_NETWORK'))
  await state.submit()
  expect(state.pending.value).toBeTruthy()
  state.title.value = '改了标题'
  mocks.create.mockResolvedValueOnce(row(1))
  await state.submit()
  expect(mocks.create.mock.calls[1]![1].requestKey).toBe(mocks.create.mock.calls[0]![1].requestKey)
  expect(mocks.create.mock.calls[1]![1].title).toBe('初始标题')
})
it('记录内上传自动带上当前记录编号，归档阻止打开上传', async () => {
  const { state, props } = mount({ postId: 12 })
  await flush()
  state.start('create')
  state.title.value = '关联资料'
  state.uploadFile.value = new File(['文件'], '资料.txt')
  mocks.create.mockResolvedValue(row(1))
  await state.submit()
  expect(mocks.create.mock.calls[0]![1].postId).toBe(12)
  props.archived = true
  await flush()
  state.start('create')
  expect(state.editor.value).toBeUndefined()
})
