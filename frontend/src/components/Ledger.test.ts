import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CircleLedgers from './CircleLedgers.vue'
import LedgerExpenseEditor from './LedgerExpenseEditor.vue'
import type { LedgerDetail, LedgerExpenseInput, LedgerSummary } from '../lib/ledger'

const mocks = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn(), members: vi.fn(), create: vi.fn(), addExpense: vi.fn(), editExpense: vi.fn() }))
vi.mock('../lib/ledger', async original => ({ ...await original<typeof import('../lib/ledger')>(), ledgerApi: mocks }))
vi.mock('../lib/api', () => ({ http: {}, errorMessage: (error: Error) => error.message }))
vi.mock('../stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1 } }) }))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
vi.mock('./LedgerDetailPanel.vue', () => ({ default: {} }))
const renderer = createRenderer<object, object>({ patchProp() {}, insert() {}, remove() {}, createElement: () => ({}), createText: () => ({}), createComment: () => ({}), setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null })
const unmounts: (() => void)[] = []
function mount<T>(component: typeof CircleLedgers | typeof LedgerExpenseEditor, props: Record<string, unknown>) {
  let state!: T
  const emit = vi.fn()
  const app = renderer.createApp({ setup() { state = component.setup!(props as never, { expose() {}, emit } as never) as unknown as T; return () => h('div') } })
  app.provide(ssrContextKey, { modules: new Set() }); app.mount({}); unmounts.push(() => app.unmount())
  return { state, emit }
}
function detail(id = 1): LedgerDetail { return { id, circleId: 7, creatorId: 1, title: '周末', description: '', revision: 0, canWrite: true, expensesLocked: false, participants: [{ userId: 1, displayName: '我', active: true }, { userId: 2, displayName: '朋友', active: true }], expenses: [], total: '0.00', balances: [], transfers: [], settlements: [], createdAt: '' } }
function summary(id: number): LedgerSummary { return { id, circleId: 7, title: '旅行', description: '', total: '0.00', expenseCount: 0, participantCount: 2, myNet: '0.00', settled: true, updatedAt: '' } }
function denied(status: number) { return new AxiosError('权限或版本已变化', undefined, undefined, undefined, { status, data: {}, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }) }
async function flush() { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick() }
beforeEach(() => {
  vi.clearAllMocks(); vi.spyOn(console, 'warn').mockImplementation(() => {})
  mocks.list.mockResolvedValue({ items: [], nextCursor: null }); mocks.members.mockResolvedValue([{ user: { id: 1 } }, { user: { id: 2 } }]); mocks.detail.mockResolvedValue(detail())
})
afterEach(() => { unmounts.splice(0).forEach(unmount => unmount()); vi.restoreAllMocks() })
type ListState = { items: Ref<LedgerSummary[]>; detail: Ref<LedgerDetail | undefined>; cursor: Ref<number | undefined>; retryMore: Ref<boolean>; title: Ref<string>; description: Ref<string>; participantIds: Ref<number[]>; editor: Ref<boolean>; pending: Ref<unknown>; load: (more?: boolean) => Promise<void>; open: (id: number) => Promise<void>; createOpen: () => Promise<void>; create: () => Promise<void> }
type EditorState = { purpose: Ref<string>; amount: Ref<string>; payerId: Ref<number>; occurredOn: Ref<string>; splitMode: Ref<'EQUAL' | 'CUSTOM'>; selected: Ref<number[]>; custom: Ref<Record<number, string>>; error: Ref<string>; pending: Ref<LedgerExpenseInput | undefined>; conflict: Ref<boolean>; save: () => Promise<void>; refresh: () => Promise<void> }

describe('账本列表和权限变化', () => {
  it('翻页失败保留已有内容，权限失效时清空私密账本', async () => {
    mocks.list.mockResolvedValueOnce({ items: [summary(3)], nextCursor: 3 })
    const { state } = mount<ListState>(CircleLedgers, reactive({ circleId: 7 })); await flush()
    mocks.list.mockRejectedValueOnce(new Error('网络中断')); await state.load(true)
    expect(state.items.value.map(s => s.id)).toEqual([3]); expect(state.cursor.value).toBe(3); expect(state.retryMore.value).toBe(true)
    mocks.list.mockRejectedValueOnce(denied(404)); await state.load(true)
    expect(state.items.value).toEqual([]); expect(state.detail.value).toBeUndefined()
  })
  it('切圈后迟到的详情不会显示在新圈子', async () => {
    const props = reactive({ circleId: 7 }); const { state } = mount<ListState>(CircleLedgers, props); await flush()
    let finish!: (value: LedgerDetail) => void
    mocks.detail.mockReturnValueOnce(new Promise<LedgerDetail>(resolve => { finish = resolve })); const old = state.open(1)
    props.circleId = 8; await flush(); finish(detail()); await old
    expect(state.detail.value).toBeUndefined()
  })
  it('创建响应丢失后冻结原输入，重试复用同一个请求', async () => {
    const { state } = mount<ListState>(CircleLedgers, reactive({ circleId: 7 })); await state.createOpen()
    state.title.value = '海边'; state.participantIds.value = [1, 2]
    mocks.create.mockRejectedValueOnce(new Error('响应中断')); await state.create()
    const original = mocks.create.mock.calls[0]![1]; expect(state.pending.value).toEqual(original)
    mocks.create.mockResolvedValueOnce(detail()); await state.create()
    expect(mocks.create.mock.calls[1]![1]).toEqual(original); expect(state.editor.value).toBe(false)
  })
})
describe('记账表单', () => {
  function editor() {
    const props = reactive({ open: true, ledger: detail() }); const mounted = mount<EditorState>(LedgerExpenseEditor, props)
    mounted.state.purpose.value = '晚饭'; mounted.state.amount.value = '10.00'
    return { ...mounted, props }
  }
  it('自定义分摊不相等时拦截，不发送请求', async () => {
    const { state } = editor(); state.splitMode.value = 'CUSTOM'; state.custom.value = { 1: '5', 2: '4.99' }
    await state.save(); expect(mocks.addExpense).not.toHaveBeenCalled(); expect(state.error.value).toContain('合计')
  })
  it('保存响应丢失后保留内容并复用幂等键', async () => {
    const { state } = editor(); mocks.addExpense.mockRejectedValueOnce(new Error('响应中断')); await state.save()
    const original = mocks.addExpense.mock.calls[0]![2]; expect(state.purpose.value).toBe('晚饭'); expect(state.pending.value).toEqual(original)
    mocks.addExpense.mockResolvedValueOnce(detail()); await state.save(); expect(mocks.addExpense.mock.calls[1]![2]).toEqual(original)
  })
  it('版本冲突刷新后保留草稿并使用新版本', async () => {
    const { state, emit } = editor(); mocks.addExpense.mockRejectedValueOnce(denied(409)); await state.save(); expect(state.conflict.value).toBe(true)
    mocks.detail.mockResolvedValueOnce({ ...detail(), revision: 4 }); await state.refresh(); expect(state.purpose.value).toBe('晚饭'); expect(state.amount.value).toBe('10.00'); expect(emit).toHaveBeenCalledWith('update', expect.objectContaining({ revision: 4 }))
    mocks.addExpense.mockResolvedValueOnce(detail()); await state.save(); expect(mocks.addExpense.mock.calls[1]![2].revision).toBe(4)
  })
  it('已归档或结算锁定时阻止写入，权限失效通知父组件清理', async () => {
    const { state, props, emit } = editor(); props.ledger.expensesLocked = true; await state.save(); expect(mocks.addExpense).not.toHaveBeenCalled()
    props.ledger.expensesLocked = false; mocks.addExpense.mockRejectedValueOnce(denied(404)); await state.save(); expect(emit).toHaveBeenCalledWith('unavailable')
  })
})
