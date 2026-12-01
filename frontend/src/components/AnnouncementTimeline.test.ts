import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import Timeline from './AnnouncementTimeline.vue'
import type { Announcement, AnnouncementPage } from '../types'
const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  detail: vi.fn(),
  read: vi.fn(),
  readBatch: vi.fn(),
  mark: vi.fn(),
  refresh: vi.fn(),
  route: { query: {} as Record<string, unknown> },
}))
vi.mock('../lib/api', () => ({
  api: {
    announcements: mocks.list,
    announcement: mocks.detail,
    readAnnouncement: mocks.read,
    readAnnouncements: mocks.readBatch,
  },
  errorMessage: (e: Error) => e.message,
}))
vi.mock('../stores/notice', () => ({
  useNoticeStore: () => ({ markRead: mocks.mark, load: mocks.refresh }),
}))
vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ replace: vi.fn() }),
}))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
type State = {
  items: Ref<Announcement[]>
  groups: Ref<{ date: string; entries: Announcement[] }[]>
  visibleItems: Ref<Announcement[]>
  expandedCount: Ref<number>
  hasMore: Ref<boolean>
  kind: Ref<string>
  order: Ref<string>
  cursor: Ref<string | undefined>
  error: Ref<string>
  retryMore: Ref<boolean>
  selected: Ref<Announcement | undefined>
  detailError: Ref<string>
  detailLoading: Ref<boolean>
  detailLoadingVisible: Ref<boolean>
  load: (more?: boolean) => Promise<void>
  expandMore: () => Promise<void>
  show: (id: number) => Promise<void>
  readAll: () => Promise<void>
  close: () => void
}
const closes: (() => void)[] = []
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
function page(ids: number[], nextCursor?: string): AnnouncementPage {
  return {
    items: ids.map((id) => ({
      id,
      revision: 1,
      title: '公告 ' + id,
      body: '正文',
      summary: '摘要',
      kind: 'UPDATE',
      occurredOn: '2026-11-21',
      publishedAt: '2026-11-23T08:00:00Z',
      updatedAt: '2026-11-23T08:00:00Z',
      historical: true,
      read: false,
    })),
    nextCursor,
  }
}
function setup() {
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = Timeline.setup!({}, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  closes.push(() => app.unmount())
  return state
}
async function flush() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
  await nextTick()
}
beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocks.route = reactive({ query: {} })
  mocks.list.mockResolvedValue(page([]))
  mocks.read.mockResolvedValue({ markedIds: [1] })
  mocks.refresh.mockResolvedValue(undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  closes.splice(0).forEach((close) => close())
  vi.restoreAllMocks()
})
describe('公告时间线真实组件状态', () => {
  it('默认最新在前先展开六项，继续展开保留前文并合并同一天', async () => {
    const first = page([8, 7, 6, 5, 4, 3, 2, 1])
    first.items[0]!.occurredOn = '2026-11-23'
    first.items[7]!.occurredOn = '2026-11-20'
    mocks.list.mockResolvedValueOnce(first)
    const state = setup()
    await flush()
    expect(mocks.list).toHaveBeenCalledWith(
      { kind: 'all', order: 'newest', cursor: undefined },
      expect.any(AbortSignal),
    )
    expect(
      state.groups.value.map((group) => [group.date, group.entries.map((item) => item.id)]),
    ).toEqual([
      ['2026-11-23', [8]],
      ['2026-11-21', [7, 6, 5, 4, 3]],
    ])
    await state.expandMore()
    expect(
      state.groups.value.map((group) => [group.date, group.entries.map((item) => item.id)]),
    ).toEqual([
      ['2026-11-23', [8]],
      ['2026-11-21', [7, 6, 5, 4, 3, 2]],
      ['2026-11-20', [1]],
    ])
    expect(state.hasMore.value).toBe(false)
    expect(mocks.list).toHaveBeenCalledTimes(1)
  })
  it('下一批失败保留已展开内容，原游标重试，成功后去重追加', async () => {
    mocks.list.mockResolvedValueOnce(
      page(
        Array.from({ length: 12 }, (_, i) => i + 1),
        'edge',
      ),
    )
    const state = setup()
    await flush()
    await state.expandMore()
    mocks.list.mockRejectedValueOnce(new Error('展开失败'))
    await state.expandMore()
    expect(state.visibleItems.value.map((row) => row.id)).toEqual(
      Array.from({ length: 12 }, (_, i) => i + 1),
    )
    expect(state.expandedCount.value).toBe(12)
    expect(state.cursor.value).toBe('edge')
    mocks.list.mockResolvedValueOnce(page([12, 13, 14]))
    await state.load(state.retryMore.value)
    expect(state.visibleItems.value.map((row) => row.id)).toEqual(
      Array.from({ length: 14 }, (_, i) => i + 1),
    )
    expect(state.items.value).toHaveLength(14)
    expect(state.hasMore.value).toBe(false)
    expect(mocks.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 'edge' }),
      expect.any(AbortSignal),
    )
  })
  it('切换类型重置展开数量，迟到的更多更新不带回旧内容', async () => {
    mocks.list.mockResolvedValueOnce(
      page(
        Array.from({ length: 12 }, (_, i) => i + 1),
        'edge',
      ),
    )
    const state = setup()
    await flush()
    await state.expandMore()
    let finish!: (page: AnnouncementPage) => void
    mocks.list.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const pending = state.expandMore()
    mocks.list.mockResolvedValueOnce(page([99]))
    state.kind.value = 'NOTICE'
    await flush()
    finish(page([13, 14]))
    await pending
    expect(state.expandedCount.value).toBe(6)
    expect(state.visibleItems.value.map((row) => row.id)).toEqual([99])
    expect(mocks.list).toHaveBeenLastCalledWith(
      { kind: 'NOTICE', order: 'newest', cursor: undefined },
      expect.any(AbortSignal),
    )
  })
  it('批量已读只提交已展开的六项，预取的其余内容保持未读', async () => {
    mocks.list.mockResolvedValueOnce(page(Array.from({ length: 12 }, (_, i) => i + 1)))
    mocks.readBatch.mockResolvedValueOnce({ markedIds: [1, 2, 3, 4, 5, 6] })
    const state = setup()
    await flush()
    await state.readAll()
    expect(mocks.readBatch).toHaveBeenCalledWith(
      [1, 2, 3, 4, 5, 6].map((id) => ({ id, revision: 1 })),
    )
    expect(state.visibleItems.value.every((item) => item.read)).toBe(true)
    expect(state.items.value.slice(6).every((item) => !item.read)).toBe(true)
  })
  it('展开到末尾后不再发起请求', async () => {
    mocks.list.mockResolvedValueOnce(page([1]))
    const state = setup()
    await flush()
    await state.expandMore()
    expect(state.expandedCount.value).toBe(6)
    expect(state.visibleItems.value.map((row) => row.id)).toEqual([1])
    expect(mocks.list).toHaveBeenCalledTimes(1)
  })
  it('超过八十条时分批标记，失败保留已成功批次，重试只发送未读部分', async () => {
    mocks.list.mockResolvedValueOnce(page(Array.from({ length: 90 }, (_, i) => i + 1)))
    const state = setup()
    await flush()
    for (let i = 0; i < 14; i++) await state.expandMore()
    mocks.readBatch
      .mockResolvedValueOnce({ markedIds: Array.from({ length: 80 }, (_, i) => i + 1) })
      .mockRejectedValueOnce(new Error('标记失败'))
    await state.readAll()
    expect(mocks.readBatch.mock.calls.map((call) => call[0].length)).toEqual([80, 10])
    expect(state.items.value.filter((row) => row.read)).toHaveLength(80)
    mocks.readBatch.mockResolvedValueOnce({
      markedIds: Array.from({ length: 10 }, (_, i) => i + 81),
    })
    await state.readAll()
    expect(mocks.readBatch.mock.lastCall?.[0]).toEqual(
      Array.from({ length: 10 }, (_, i) => ({ id: i + 81, revision: 1 })),
    )
    expect(state.items.value.every((row) => row.read)).toBe(true)
  })
  it('切排序丢弃旧加载结果', async () => {
    const state = setup()
    await flush()
    let finish!: (page: AnnouncementPage) => void
    mocks.list.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const old = state.load()
    mocks.list.mockResolvedValueOnce(page([7]))
    state.order.value = 'oldest'
    await flush()
    finish(page([1]))
    await old
    expect(state.items.value.map((row) => row.id)).toEqual([7])
  })
  it('详情关闭后迟到结果不恢复公告', async () => {
    const state = setup()
    await flush()
    let finish!: (item: Announcement) => void
    mocks.detail.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const pending = state.show(1)
    state.close()
    finish(page([1]).items[0]!)
    await pending
    expect(state.selected.value).toBeUndefined()
    expect(mocks.read).not.toHaveBeenCalled()
  })
  it('先打开正文再标记版本，失败不谎称已读', async () => {
    mocks.list.mockResolvedValueOnce(page([1]))
    mocks.detail.mockResolvedValueOnce(page([1]).items[0])
    mocks.read.mockRejectedValueOnce(new Error('读状态失败'))
    const state = setup()
    await flush()
    await state.show(1)
    expect(state.selected.value?.read).toBe(false)
    expect(state.detailError.value).toContain('内容已打开')
    expect(mocks.mark).not.toHaveBeenCalled()
    expect(mocks.read).toHaveBeenCalledWith(1, 1)
  })
  it('已读写入仍在等待时，正文已经就绪且不再展示加载提示', async () => {
    mocks.detail.mockResolvedValueOnce(page([1]).items[0])
    let finish!: (value: { markedIds: number[] }) => void
    mocks.read.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const state = setup()
    await flush()
    const pending = state.show(1)
    await flush()
    expect(state.selected.value?.id).toBe(1)
    expect(state.detailLoading.value).toBe(false)
    expect(state.detailLoadingVisible.value).toBe(false)
    expect(state.selected.value?.read).toBe(false)
    finish({ markedIds: [1] })
    await pending
    expect(state.selected.value?.read).toBe(true)
  })
  it('关闭后已读写入仍更新同版本列表，但不重新打开正文', async () => {
    mocks.list.mockResolvedValueOnce(page([1]))
    mocks.detail.mockResolvedValueOnce(page([1]).items[0])
    let finish!: (value: { markedIds: number[] }) => void
    mocks.read.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const state = setup()
    await flush()
    const pending = state.show(1)
    await flush()
    state.close()
    finish({ markedIds: [1] })
    await pending
    expect(state.selected.value).toBeUndefined()
    expect(state.items.value[0]?.read).toBe(true)
    expect(mocks.mark).toHaveBeenCalledWith(1, 1)
    expect(mocks.refresh).toHaveBeenCalledOnce()
  })
  it('慢请求延迟展示加载占位，关闭后定时器和迟到结果都不能恢复弹窗', async () => {
    vi.useFakeTimers()
    try {
      let finish!: (item: Announcement) => void
      mocks.detail.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve
        }),
      )
      const state = setup()
      await flush()
      const pending = state.show(1)
      expect(state.detailLoadingVisible.value).toBe(false)
      await vi.advanceTimersByTimeAsync(179)
      expect(state.detailLoadingVisible.value).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(state.detailLoadingVisible.value).toBe(true)
      state.close()
      finish(page([1]).items[0]!)
      await pending
      expect(state.detailLoadingVisible.value).toBe(false)
      expect(state.selected.value).toBeUndefined()
      expect(mocks.read).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
  it('再次打开必须重新鉴权，失败不展示上次正文', async () => {
    mocks.detail.mockResolvedValueOnce({ ...page([1]).items[0]!, read: true })
    const state = setup()
    await flush()
    await state.show(1)
    state.close()
    mocks.detail.mockRejectedValueOnce(new Error('公告不可见'))
    await state.show(1)
    expect(state.selected.value).toBeUndefined()
    expect(state.detailError.value).toBe('公告不可见')
    expect(state.detailLoading.value).toBe(false)
    expect(mocks.detail).toHaveBeenCalledTimes(2)
    expect(mocks.read).not.toHaveBeenCalled()
  })
})
