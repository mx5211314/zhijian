import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CircleSharedItems from './CircleSharedItems.vue'
import type { SharedItem, SharedItemDetail, SharedItemPage } from '../lib/shared-items'

const mocks = vi.hoisted(() => ({
  list: vi.fn(), detail: vi.fn(), create: vi.fn(), edit: vi.fn(), apply: vi.fn(), decide: vi.fn(), cancel: vi.fn(),
  handover: vi.fn(), extend: vi.fn(), remove: vi.fn(), members: vi.fn(), message: vi.fn(), ask: vi.fn(),
}))
vi.mock('../lib/api', () => ({ api: { members: mocks.members }, errorMessage: (error: Error) => error.message }))
vi.mock('../lib/shared-items', async () => ({ ...await vi.importActual<typeof import('../lib/shared-items')>('../lib/shared-items'), sharedItems: mocks }))
vi.mock('../stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1 } }) }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ message: mocks.message }) }))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
vi.mock('./SharedItemNotices.vue', () => ({ default: {} }))
const renderer = createRenderer<object, object>({ patchProp: () => {}, insert: () => {}, remove: () => {}, createElement: () => ({}), createText: () => ({}), createComment: () => ({}), setText: () => {}, setElementText: () => {}, parentNode: () => null, nextSibling: () => null })
interface State {
  items: Ref<SharedItem[]>; cursor: Ref<number | undefined>; detail: Ref<SharedItemDetail | undefined>; error: Ref<string>
  editor: Ref<string | undefined>; name: Ref<string>; description: Ref<string>; formError: Ref<string>; stale: Ref<boolean>
  filter: Ref<string>; note: Ref<string>; startsOn: Ref<string>; dueOn: Ref<string>; busy: Ref<boolean>
  load(more?: boolean): Promise<void>; open(id: number): Promise<void>; start(mode: string): Promise<void>; submit(): Promise<void>
}
const unmounts: (() => void)[] = []
function row(id = 1): SharedItem { return { id, circleId: 1, name: '露营相机', description: '', owner: { id: 1, displayName: '物主' }, custodian: { id: 1, displayName: '保管人' }, status: 'AVAILABLE', revision: 0, photos: [], canManage: true, canApply: true, writable: true } }
function mount() {
  const props = reactive({ circleId: 1, archived: false })
  let state!: State
  const app = renderer.createApp({ setup() { state = CircleSharedItems.setup!(props as never, { expose: () => {}, emit: vi.fn() } as never) as unknown as State; return () => h('div') } })
  app.provide(ssrContextKey, { modules: new Set() }); app.mount({}); unmounts.push(() => app.unmount())
  return { state, props }
}
function deferred<T>() { let resolve!: (data: T) => void; const promise = new Promise<T>(r => { resolve = r }); return { promise, resolve } }
async function flush() { for (let i = 0; i < 8; i++) await nextTick() }
function failure(status: number) { return new AxiosError('访问已失效', 'ERR_BAD_RESPONSE', undefined, undefined, { status, data: {}, statusText: '', headers: new AxiosHeaders(), config: { headers: new AxiosHeaders() } }) }
beforeEach(() => {
  vi.clearAllMocks(); mocks.list.mockResolvedValue({ items: [row()], nextCursor: 1 }); mocks.detail.mockResolvedValue({ item: row(), loans: [], handovers: [] }); mocks.members.mockResolvedValue([{ user: { id: 1, displayName: '我' }, role: 'MEMBER' }])
})
afterEach(() => { unmounts.splice(0).forEach(unmount => unmount()) })
it('切圈后忽略旧圈子迟到的物品和借还详情', async () => {
  const oldList = deferred<SharedItemPage>(), oldDetail = deferred<SharedItemDetail>()
  mocks.list.mockReturnValueOnce(oldList.promise); mocks.detail.mockReturnValueOnce(oldDetail.promise)
  const { state, props } = mount(); void state.open(1); props.circleId = 2; await flush()
  oldList.resolve({ items: [row(99)] }); oldDetail.resolve({ item: row(99), loans: [], handovers: [] }); await flush()
  expect(state.items.value.map(r => r.id)).toEqual([1]); expect(state.detail.value).toBeUndefined()
})
it('翻页网络失败保留现有内容，权限丢失后清空所有私密状态', async () => {
  const { state } = mount(); await flush(); await state.open(1)
  mocks.list.mockRejectedValueOnce(new Error('断线')); await state.load(true); expect(state.items.value).toHaveLength(1); expect(state.cursor.value).toBe(1)
  for (const status of [401, 403, 404]) {
    await state.start('edit'); mocks.list.mockRejectedValueOnce(failure(status)); await state.load(true)
    expect(state.items.value).toEqual([]); expect(state.detail.value).toBeUndefined(); expect(state.editor.value).toBeUndefined()
    await state.load(); await state.open(1)
  }
})
it('申请日期倒置时前端阻止提交', async () => {
  const { state } = mount(); await flush(); await state.open(1); await state.start('apply')
  state.startsOn.value = '2090-01-02'; state.dueOn.value = '2090-01-01'; await state.submit()
  expect(mocks.apply).not.toHaveBeenCalled(); expect(state.formError.value).toContain('早于借用')
})
it('不确定的登记重试保留幂等编号', async () => {
  const { state } = mount(); await flush(); await state.start('create'); state.name.value = '相机'
  mocks.create.mockRejectedValueOnce(new AxiosError('断线', 'ERR_NETWORK')); await state.submit()
  mocks.create.mockResolvedValueOnce(row()); await state.submit()
  expect(mocks.create.mock.calls[1]![1].requestKey).toBe(mocks.create.mock.calls[0]![1].requestKey)
  expect(state.editor.value).toBeUndefined()
})
it('陈旧版本禁止继续提交，归档后禁止打开编辑', async () => {
  const { state, props } = mount(); await flush(); await state.open(1); await state.start('edit')
  mocks.edit.mockRejectedValueOnce(failure(409)); await state.submit(); expect(state.stale.value).toBe(true)
  await state.submit(); expect(mocks.edit).toHaveBeenCalledTimes(1)
  props.archived = true; await flush(); await state.start('create'); expect(state.editor.value).toBeUndefined()
})
it('缺少交接说明时不允许确认', async () => {
  const { state } = mount(); await flush(); await state.open(1); await state.start('OUT'); await state.submit()
  expect(mocks.handover).not.toHaveBeenCalled(); expect(state.formError.value).toContain('交接')
})
