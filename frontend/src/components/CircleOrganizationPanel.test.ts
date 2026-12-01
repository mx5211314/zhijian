import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ssrContextKey, type Ref } from 'vue'
import CircleOrganizationPanel from './CircleOrganizationPanel.vue'
import type { Circle } from '../types'

const mocks = vi.hoisted(() => ({ circles: vi.fn(), save: vi.fn(), changed: vi.fn(), message: vi.fn() }))
vi.mock('../lib/api', () => ({ api: { circles: mocks.circles }, errorMessage: (error: Error) => error.message }))
vi.mock('../lib/circle-organization', async original => ({ ...await original<typeof import('../lib/circle-organization')>(), circleOrganization: { save: mocks.save } }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ changed: mocks.changed, message: mocks.message }) }))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
const renderer = createRenderer<object, object>({ patchProp() {}, insert() {}, remove() {}, createElement: () => ({}), createText: () => ({}), createComment: () => ({}), setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null })
const unmounts: (() => void)[] = []
type State = { open: Ref<boolean>; loading: Ref<boolean>; saving: Ref<boolean>; error: Ref<string>; circles: Ref<Circle[]>; show: () => void; close: () => void; load: () => Promise<void>; save: () => Promise<void> }
function mount() {
  let state!: State
  const app = renderer.createApp({ setup() { state = CircleOrganizationPanel.setup!({}, { expose() {} } as never) as unknown as State; return () => h('div') } })
  app.provide(ssrContextKey, { modules: new Set() }); app.mount({})
  const unmount = () => app.unmount(); unmounts.push(unmount); return { state, unmount }
}
const circle = (id: number) => ({ id, status: 'ACTIVE', pinned: false }) as Circle
async function flush() { await Promise.resolve(); await nextTick(); await Promise.resolve() }
beforeEach(() => {
  vi.clearAllMocks(); mocks.circles.mockResolvedValue([circle(1), circle(2)]); mocks.save.mockResolvedValue([]); mocks.changed.mockResolvedValue(undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { unmounts.splice(0).forEach(unmount => unmount()); vi.restoreAllMocks() })

describe('圈子整理保存和迟到请求', () => {
  it('取消只修改本地副本，不提交也不污染导航数据', async () => {
    const source = [circle(1), circle(2)]; mocks.circles.mockResolvedValue(source)
    const { state } = mount(); state.show(); await flush()
    state.circles.value[0]!.pinned = true; state.close()
    expect(source[0]!.pinned).toBe(false); expect(mocks.save).not.toHaveBeenCalled(); expect(state.open.value).toBe(false)
  })
  it('保存串行防止双击，成功后统一刷新导航', async () => {
    const { state } = mount(); state.show(); await flush()
    let finish!: (value: Circle[]) => void
    mocks.save.mockReturnValueOnce(new Promise<Circle[]>(done => { finish = done }))
    const pending = state.save(); await state.save(); state.close()
    expect(mocks.save).toHaveBeenCalledTimes(1); expect(state.open.value).toBe(true)
    finish([circle(1), circle(2)]); await pending
    expect(mocks.changed).toHaveBeenCalledTimes(1); expect(state.open.value).toBe(false)
  })
  it('保存失败保留草稿，要求重新加载再提交', async () => {
    const { state } = mount(); state.show(); await flush(); state.circles.value[0]!.pinned = true
    mocks.save.mockRejectedValueOnce(new Error('圈子列表已变化')); await state.save()
    expect(state.open.value).toBe(true); expect(state.error.value).toContain('已变化'); expect(state.circles.value[0]!.pinned).toBe(true)
    await state.save(); expect(mocks.save).toHaveBeenCalledTimes(1); expect(mocks.message).not.toHaveBeenCalled()
    await state.load(); expect(state.error.value).toBe(''); expect(state.circles.value[0]!.pinned).toBe(false)
  })
  it('关闭后旧请求不能覆盖重新打开的列表', async () => {
    let finish!: (value: Circle[]) => void
    mocks.circles.mockReturnValueOnce(new Promise<Circle[]>(done => { finish = done }))
    const { state } = mount(); state.show(); state.close(); state.show(); await flush()
    finish([circle(99)]); await flush()
    expect(state.circles.value.map(c => c.id)).toEqual([1, 2]); expect(state.loading.value).toBe(false)
  })
  it('退出页面后保存响应不刷新其他账号的导航', async () => {
    const { state, unmount } = mount(); state.show(); await flush()
    let finish!: (value: Circle[]) => void
    mocks.save.mockReturnValueOnce(new Promise<Circle[]>(done => { finish = done }))
    const pending = state.save(); unmount(); finish([circle(1)]); await pending
    expect(mocks.changed).not.toHaveBeenCalled(); expect(mocks.message).not.toHaveBeenCalled()
  })
})
