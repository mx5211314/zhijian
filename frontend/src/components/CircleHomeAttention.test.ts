import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CircleHomeAttention from './CircleHomeAttention.vue'
import type { Circle, CircleActivity } from '../types'

const mocks = vi.hoisted(() => ({ activities: vi.fn() }))
vi.mock('../lib/api', () => ({ api: { activities: mocks.activities }, errorMessage: (cause: Error) => cause.message }))
const renderer = createRenderer<object, object>({
  patchProp: () => {}, insert: () => {}, remove: () => {},
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  setText: () => {}, setElementText: () => {}, parentNode: () => null, nextSibling: () => null,
})
type State = { activities: Ref<CircleActivity[]>; loading: Ref<boolean>; error: Ref<string>; load: () => Promise<void> }
const unmounts: (() => void)[] = []
const page = (ids: number[]) => ({ items: ids.map(id => ({ id })), nextCursor: null })
function setup() {
  const props = reactive({ circle: { id: 1 } as Circle, refreshKey: 0, onAccessLost: undefined })
  const emit = vi.fn()
  let state!: State
  const app = renderer.createApp({ setup() {
    state = CircleHomeAttention.setup!(props, { expose: () => {}, emit } as never) as unknown as State
    return () => h('div')
  } })
  app.provide(ssrContextKey, {})
  app.mount({})
  const unmount = () => app.unmount()
  unmounts.push(unmount)
  return { state, props, emit, unmount }
}
async function flush() { await Promise.resolve(); await Promise.resolve(); await nextTick() }
beforeEach(() => mocks.activities.mockReset().mockResolvedValue(page([])))
afterEach(() => { unmounts.splice(0).forEach(fn => fn()); vi.restoreAllMocks() })

describe('圈子首页活动摘要', () => {
  it('复用近期活动列表，只保留前三项，不继续翻页', async () => {
    mocks.activities.mockResolvedValue({ ...page([1, 2, 3, 4]), nextCursor: 'more' })
    const { state } = setup()
    await flush()
    expect(state.activities.value.map(item => item.id)).toEqual([1, 2, 3])
    expect(mocks.activities).toHaveBeenCalledExactlyOnceWith(1, { filter: 'upcoming' }, expect.any(AbortSignal))
  })
  it('切圈取消旧请求，迟到成功不能串入新圈子', async () => {
    let finish!: (value: ReturnType<typeof page>) => void
    mocks.activities.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const { state, props } = setup()
    const signal = mocks.activities.mock.calls[0]![2] as AbortSignal
    mocks.activities.mockResolvedValueOnce(page([8]))
    props.circle = { id: 2 } as Circle
    await flush()
    expect(signal.aborted).toBe(true)
    finish(page([1]))
    await flush()
    expect(state.activities.value.map(item => item.id)).toEqual([8])
    expect(mocks.activities).toHaveBeenLastCalledWith(2, { filter: 'upcoming' }, expect.any(AbortSignal))
  })
  it('刷新时移除旧摘要，失败可手动重试', async () => {
    mocks.activities.mockResolvedValueOnce(page([1]))
    const { state, props } = setup()
    await flush()
    mocks.activities.mockRejectedValueOnce(new Error('近期活动暂时不可用'))
    props.refreshKey++
    await flush()
    expect(state.activities.value).toEqual([])
    expect(state.error.value).toBe('近期活动暂时不可用')
    expect(state.loading.value).toBe(false)
    mocks.activities.mockResolvedValueOnce(page([9]))
    await state.load()
    expect(state.error.value).toBe('')
    expect(state.activities.value[0]?.id).toBe(9)
  })
  it('失去圈子权限时发出重新鉴权事件，不保留旧摘要', async () => {
    const { state, emit } = setup()
    await flush()
    mocks.activities.mockRejectedValueOnce(Object.assign(new Error('无权查看圈内活动'), { isAxiosError: true, response: { status: 403 } }))
    await state.load()
    expect(emit).toHaveBeenCalledExactlyOnceWith('accessLost')
    expect(state.activities.value).toEqual([])
  })
  it('卸载取消请求，迟到失败不触发旧页面重新鉴权', async () => {
    let fail!: (cause: unknown) => void
    mocks.activities.mockReturnValueOnce(new Promise((_, reject) => { fail = reject }))
    const { state, emit } = setup()
    const signal = mocks.activities.mock.calls[0]![2] as AbortSignal
    unmounts.pop()!()
    fail(Object.assign(new Error('旧圈子无权访问'), { isAxiosError: true, response: { status: 403 } }))
    await flush()
    expect(signal.aborted).toBe(true)
    expect(emit).not.toHaveBeenCalled()
    expect(state.error.value).toBe('')
  })
})
