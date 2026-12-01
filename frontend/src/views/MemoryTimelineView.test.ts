import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ssrContextKey, type Ref } from 'vue'
import MemoryTimelineView from './MemoryTimelineView.vue'
import type { MemoryTimelineMode, MemoryTimelinePage, Post } from '../types'

const mocks = vi.hoisted(() => ({ timeline: vi.fn() }))
vi.mock('../lib/api', () => ({
  api: { memoryTimeline: mocks.timeline },
  errorMessage: (error: Error) => error.message,
}))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ refreshKey: 0 }) }))
vi.mock('../components/PostCard.vue', () => ({ default: {} }))
type State = {
  mode: Ref<MemoryTimelineMode>
  year: Ref<string>
  search: Ref<string>
  items: Ref<Post[]>
  cursor: Ref<string | undefined>
  error: Ref<string>
  loading: Ref<boolean>
  retryMore: Ref<boolean>
  years: Ref<number[]>
  load: (more?: boolean) => Promise<void>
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
function page(ids: number[], nextCursor?: string): MemoryTimelinePage {
  return {
    items: ids.map((id) => ({ id }) as Post),
    nextCursor,
    years: [2024],
    undatedCount: 1,
    today: '2026-11-23',
  }
}
function setup() {
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = MemoryTimelineView.setup!({}, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return state
}
async function flush() {
  await Promise.resolve()
  await nextTick()
}
beforeEach(() => {
  mocks.timeline.mockReset().mockResolvedValue(page([]))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.restoreAllMocks()
})
describe('回忆时间轴加载', () => {
  it('下一页失败保留旧页，用原游标重试并去重', async () => {
    mocks.timeline.mockResolvedValueOnce(page([1], 'old-cursor'))
    const state = setup()
    await flush()
    mocks.timeline.mockRejectedValueOnce(new Error('下一页失败'))
    await state.load(true)
    expect(state.items.value.map((item) => item.id)).toEqual([1])
    expect(state.cursor.value).toBe('old-cursor')
    expect(state.retryMore.value).toBe(true)
    mocks.timeline.mockResolvedValueOnce(page([1, 2]))
    await state.load(state.retryMore.value)
    expect(mocks.timeline).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 'old-cursor' }),
    )
    expect(state.items.value.map((item) => item.id)).toEqual([1, 2])
  })
  it('切筛选清空旧结果，迟到失败不能盖住新视图', async () => {
    const state = setup()
    await flush()
    let reject!: (error: Error) => void
    mocks.timeline.mockReturnValueOnce(
      new Promise<MemoryTimelinePage>((_, fail) => {
        reject = fail
      }),
    )
    const old = state.load()
    mocks.timeline.mockResolvedValueOnce(page([7]))
    state.mode.value = 'undated'
    await flush()
    reject(new Error('旧错误'))
    await old
    expect(state.error.value).toBe('')
    expect(state.items.value[0]!.id).toBe(7)
  })
  it('切到日期待补清空年份，不发非法组合', async () => {
    const state = setup()
    await flush()
    state.year.value = '2024'
    await flush()
    state.mode.value = 'undated'
    await flush()
    expect(state.year.value).toBe('')
    expect(mocks.timeline).toHaveBeenLastCalledWith(
      expect.objectContaining({ mode: 'undated', year: undefined }),
    )
  })
  it('选择年份时保留可见年份导航，读取失败不带回旧故事', async () => {
    mocks.timeline.mockResolvedValueOnce(page([1]))
    const state = setup()
    await flush()
    let reject!: (error: Error) => void
    mocks.timeline.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail
      }),
    )
    state.year.value = '2024'
    expect(state.years.value).toEqual([2024])
    expect(state.items.value).toEqual([])
    reject(new Error('筛选失败'))
    await flush()
    expect(state.years.value).toEqual([2024])
    expect(state.error.value).toBe('筛选失败')
  })
})
