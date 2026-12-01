import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CapsuleCollection from './CapsuleCollection.vue'
import CapsuleEditor from './CapsuleEditor.vue'
import CapsuleDetail from './CapsuleDetail.vue'
import { capsuleDays, capsuleMaxDate, capsuleToday, capsuleTomorrow, type Capsule, type CapsuleInput } from '../lib/capsules'

const mocks = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn(), create: vi.fn(), seal: vi.fn(), recipients: vi.fn(), upload: vi.fn(), message: vi.fn(), replace: vi.fn(), route: { query: {} } }))
vi.mock('../lib/capsules', async original => ({ ...await original<typeof import('../lib/capsules')>(), capsules: mocks }))
vi.mock('../lib/api', () => ({ http: {}, api: { upload: mocks.upload }, errorMessage: (cause: Error) => cause.message }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ circles: [{ id: 7, name: '圈子', status: 'ACTIVE' }], message: mocks.message }) }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ replace: mocks.replace }) }))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
const renderer = createRenderer<object, object>({ patchProp() {}, insert() {}, remove() {}, createElement: () => ({}), createText: () => ({}), createComment: () => ({}), setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null })
const unmounts: (() => void)[] = []
function mount<T>(component: typeof CapsuleCollection | typeof CapsuleEditor | typeof CapsuleDetail, props: Record<string, unknown>) {
  let state!: T; const emit = vi.fn()
  const app = renderer.createApp({ setup() { state = component.setup!(props as never, { expose() {}, emit } as never) as unknown as T; return () => h('div') } })
  app.provide(ssrContextKey, { modules: new Set() }); app.mount({}); unmounts.push(() => app.unmount()); return { state, emit }
}
const user = { id: 1, username: 'owner', displayName: '圈主', avatarColor: 'sage' as const, bio: '' }
function capsule(id = 1): Capsule { return { id, mode: 'GROUP', title: '给未来', circleId: 7, creator: user, opensOn: '2026-12-01', opensAt: '2026-11-30T16:00:00Z', createdAt: '2026-11-26T02:00:00Z', opened: false, canContribute: false, mySealed: true, sealedCount: 1, participants: [], entries: [] } }
function denied() { return new AxiosError('资格已变化', undefined, undefined, undefined, { status: 404, data: {}, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }) }
async function flush() { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick() }
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-26T02:00:00Z'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('document', { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  mocks.list.mockResolvedValue({ items: [] }); mocks.recipients.mockResolvedValue([{ ...user, id: 2, displayName: '圈友' }]); mocks.create.mockResolvedValue(capsule()); mocks.seal.mockResolvedValue(capsule()); mocks.detail.mockResolvedValue(capsule()); mocks.replace.mockResolvedValue(undefined)
})
afterEach(() => { unmounts.splice(0).forEach(fn => fn()); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })
type ListState = { items: Ref<Capsule[]>; filter: Ref<string>; cursor: Ref<number | null>; error: Ref<string>; retryMore: Ref<boolean>; selectedId: Ref<number | undefined>; load: (more?: boolean) => Promise<void> }
type EditorState = { mode: Ref<string>; circle: Ref<number>; title: Ref<string>; body: Ref<string>; opensOn: Ref<string>; confirmed: Ref<boolean>; selected: Ref<number[]>; error: Ref<string>; submit: () => Promise<void> }
type DetailState = { item: Ref<Capsule | undefined>; photo: Ref<unknown>; editor: Ref<boolean>; load: () => Promise<void> }
describe('胶囊日期与分页权限', () => {
  it('日期依据北京时间，跨日和十年上限不受浏览器时区影响', () => {
    expect(capsuleToday(Date.parse('2026-11-26T16:00:00Z'))).toBe('2026-11-27'); expect(capsuleTomorrow()).toBe('2026-11-27'); expect(capsuleDays('2026-12-01')).toBe(5); expect(capsuleMaxDate(Date.parse('2028-02-29T02:00:00Z'))).toBe('2038-02-28')
  })
  it('下一页失败保留列表和游标，重试去重', async () => {
    mocks.list.mockResolvedValueOnce({ items: [capsule(3), capsule(2)], nextCursor: 2 }); const { state } = mount<ListState>(CapsuleCollection, reactive({ circleId: 7 })); await flush()
    mocks.list.mockRejectedValueOnce(new Error('连接中断')); await state.load(true); expect(state.items.value.map(i => i.id)).toEqual([3, 2]); expect(state.cursor.value).toBe(2); expect(state.retryMore.value).toBe(true)
    mocks.list.mockResolvedValueOnce({ items: [capsule(2), capsule(1)] }); await state.load(true); expect(state.items.value.map(i => i.id)).toEqual([3, 2, 1])
  })
  it('权限失效后清除列表、详情和旧游标', async () => {
    mocks.list.mockResolvedValueOnce({ items: [capsule()], nextCursor: 1 }); const { state } = mount<ListState>(CapsuleCollection, reactive({ circleId: 7 })); await flush(); state.selectedId.value = 1
    mocks.list.mockRejectedValueOnce(denied()); await state.load(true); expect(state.items.value).toEqual([]); expect(state.selectedId.value).toBeUndefined(); expect(state.cursor.value).toBeUndefined()
  })
  it('切换圈子后丢弃迟到响应', async () => {
    const props = reactive({ circleId: 7 }); const { state } = mount<ListState>(CapsuleCollection, props); await flush(); let finish!: (value: { items: Capsule[] }) => void
    mocks.list.mockReturnValueOnce(new Promise(done => { finish = done })); const old = state.load(); mocks.list.mockResolvedValueOnce({ items: [capsule(8)] }); props.circleId = 8; await flush(); finish({ items: [capsule(7)] }); await old
    expect(state.items.value.map(i => i.id)).toEqual([8])
  })
})
describe('封存编辑器', () => {
  function valid(state: EditorState) { state.title.value = '未来的信'; state.body.value = '今天的心情'; state.confirmed.value = true }
  it('未知提交结果时重试复用同一封存凭证和内容，成功后清空私密文字', async () => {
    const { state, emit } = mount<EditorState>(CapsuleEditor, reactive({})); valid(state); mocks.create.mockRejectedValueOnce(new Error('响应中断')); await state.submit(); const first = mocks.create.mock.calls[0]![0] as CapsuleInput
    expect(first.mode).toBe('SELF'); expect(first.circleId).toBeNull(); expect(first.opensOn).toBe('2026-11-27'); expect(first.requestKey).toMatch(/^[0-9a-f-]{36}$/)
    state.body.value = '迟到的编辑事件也不能改变已发出的请求'; await state.submit(); expect(mocks.create.mock.calls[1]![0]).toEqual(first); expect(state.body.value).toBe(''); expect(emit).toHaveBeenCalledWith('saved', expect.objectContaining({ id: 1 }))
  })
  it('编辑内容后生成新凭证，日期、空内容和确认均在提交前拦截', async () => {
    const { state } = mount<EditorState>(CapsuleEditor, reactive({})); valid(state); state.opensOn.value = '2026-11-26'; await state.submit(); expect(state.error.value).toContain('晚于今天'); state.opensOn.value = '2026-11-27'; state.body.value = ''; await state.submit(); expect(state.error.value).toContain('至少一张照片'); state.body.value = '文字'; state.confirmed.value = false; await state.submit(); expect(state.error.value).toContain('请先确认'); expect(mocks.create).not.toHaveBeenCalled()
    state.confirmed.value = true; mocks.create.mockRejectedValueOnce(new AxiosError('已拒绝', undefined, undefined, undefined, { status: 400, data: {}, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } })); await state.submit(); const key = mocks.create.mock.calls[0]![0].requestKey; state.body.value = '修改后'; await state.submit(); expect(mocks.create.mock.calls[1]![0].requestKey).not.toBe(key)
  })
  it('共同封存必须选择当前圈友，追加只调用自己的封存接口', async () => {
    const { state } = mount<EditorState>(CapsuleEditor, reactive({ circleId: 7 })); await flush(); valid(state); await state.submit(); expect(state.error.value).toContain('当前圈友'); state.selected.value = [2]; await state.submit(); expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ mode: 'GROUP', recipientIds: [2], circleId: 7 }))
    const other = mount<EditorState>(CapsuleEditor, reactive({ capsule: capsule(3) })); other.state.body.value = '自己的那份'; other.state.confirmed.value = true; await other.state.submit(); expect(mocks.seal).toHaveBeenCalledWith(3, expect.objectContaining({ body: '自己的那份' }))
  })
})
describe('详情与失效内容', () => {
  it('刷新发现权限失效即清除文字、照片和编辑器', async () => {
    const { state, emit } = mount<DetailState>(CapsuleDetail, reactive({ id: 1 })); await flush(); expect(state.item.value?.id).toBe(1); state.photo.value = { url: 'private' }; state.editor.value = true; mocks.detail.mockRejectedValueOnce(denied()); await state.load(); expect(state.item.value).toBeUndefined(); expect(state.photo.value).toBeUndefined(); expect(state.editor.value).toBe(false); expect(emit).toHaveBeenCalledWith('unavailable', 1)
  })
})
