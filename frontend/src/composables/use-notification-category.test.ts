import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useNotificationCategory } from './use-notification-category'
import type { CategoryPage, NotificationCategory } from '../lib/notification-categories'

const mocks = vi.hoisted(() => ({ page: vi.fn(), read: vi.fn() }))
vi.mock('../lib/notification-categories', () => ({ notificationCategories: mocks }))
vi.mock('../lib/api', () => ({ errorMessage: (cause: Error) => cause.message }))
const scopes: ReturnType<typeof effectScope>[] = []
function mount(initial: NotificationCategory = 'comments') {
  const category = ref<NotificationCategory>(initial),
    scope = effectScope()
  scopes.push(scope)
  const state = scope.run(() => useNotificationCategory(category))!
  return { category, ...state, stop: () => scope.stop() }
}
function page(ids: number[], nextCursor?: number): CategoryPage {
  return {
    items: ids.map(
      (id) =>
        ({ id, read: false, kind: 'COMMENT', body: String(id) }) as CategoryPage['items'][number],
    ),
    nextCursor,
    unreadCount: 28,
  }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
async function flush() {
  for (let i = 0; i < 8; i++) await Promise.resolve()
}
beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  mocks.page.mockResolvedValue(page([]))
  mocks.read.mockResolvedValue(undefined)
})
afterEach(() => scopes.splice(0).forEach((scope) => scope.stop()))
describe('通知分类独立分页', () => {
  it('保留失败读取的方式，刷新重试不误用旧游标', async () => {
    mocks.page.mockResolvedValueOnce(page([30], 30))
    const state = mount('activities')
    await flush()
    mocks.page.mockRejectedValueOnce(new Error('首屏刷新失败'))
    await state.load()
    expect(state.retryMore.value).toBe(false)
    mocks.page.mockResolvedValueOnce(page([35], 35))
    await state.load(state.retryMore.value)
    expect(mocks.page).toHaveBeenLastCalledWith('activities', undefined, expect.any(AbortSignal))
    expect(state.items.value.map(item => item.id)).toEqual([35])
    mocks.page.mockRejectedValueOnce(new Error('分页失败'))
    await state.load(true)
    expect(state.retryMore.value).toBe(true)
    mocks.page.mockResolvedValueOnce(page([34]))
    await state.load(state.retryMore.value)
    expect(mocks.page).toHaveBeenLastCalledWith('activities', 35, expect.any(AbortSignal))
    expect(state.items.value.map(item => item.id)).toEqual([35, 34])
  })

  it('切换分类清空旧结果，迟到响应不覆盖新分类', async () => {
    const old = deferred<CategoryPage>()
    mocks.page.mockReturnValueOnce(old.promise).mockResolvedValueOnce(page([2]))
    const state = mount(),
      oldSignal = mocks.page.mock.calls[0]![2] as AbortSignal
    state.category.value = 'mentions'
    await flush()
    expect(oldSignal.aborted).toBe(true)
    expect(mocks.page).toHaveBeenLastCalledWith('mentions', undefined, expect.any(AbortSignal))
    old.resolve(page([1]))
    await flush()
    expect(state.items.value.map((item) => item.id)).toEqual([2])
  })
  it('加载更多失败保留旧记录和游标，重试时按 ID 去重', async () => {
    mocks.page
      .mockResolvedValueOnce(page([30, 29], 29))
      .mockRejectedValueOnce(new Error('网络中断'))
      .mockResolvedValueOnce(page([29, 28]))
    const state = mount()
    await flush()
    await state.load(true)
    expect(state.error.value).toBe('网络中断')
    expect(state.cursor.value).toBe(29)
    expect(state.items.value.map((item) => item.id)).toEqual([30, 29])
    await state.load(true)
    expect(mocks.page).toHaveBeenLastCalledWith('comments', 29, expect.any(AbortSignal))
    expect(state.items.value.map((item) => item.id)).toEqual([30, 29, 28])
  })
  it('标记时只提交当前选中 ID，期间到达的消息保留未读', async () => {
    const wait = deferred<void>()
    mocks.page.mockResolvedValueOnce(page([2, 1])).mockResolvedValueOnce(page([3, 2, 1]))
    mocks.read.mockReturnValueOnce(wait.promise)
    const state = mount()
    await flush()
    const pending = state.read([2, 1])
    await state.load()
    wait.resolve()
    await pending
    expect(mocks.read).toHaveBeenCalledWith('comments', [2, 1])
    expect(state.items.value.filter((item) => !item.read).map((item) => item.id)).toEqual([3])
  })
  it('报名和评论 ID 相同也不会互相覆盖已读', async () => {
    mocks.page.mockResolvedValue(page([5]))
    const state = mount('activities')
    await flush()
    await state.read([5])
    expect(mocks.read).toHaveBeenCalledWith('activities', [5])
    state.category.value = 'comments'
    await flush()
    expect(state.items.value[0]!.read).toBe(false)
  })
  it('卸载阻止迟到请求恢复私密内容', async () => {
    const wait = deferred<CategoryPage>()
    mocks.page.mockReturnValueOnce(wait.promise)
    const state = mount(),
      signal = mocks.page.mock.calls[0]![2] as AbortSignal
    state.stop()
    wait.resolve(page([7]))
    await flush()
    expect(signal.aborted).toBe(true)
    expect(state.items.value).toEqual([])
  })
  it('首次失败可重试，权限丢失清除之前的私密列表', async () => {
    mocks.page
      .mockRejectedValueOnce(new Error('暂时离线'))
      .mockResolvedValueOnce(page([4]))
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 403 }, message: '无权查看' })
    const state = mount()
    await flush()
    expect(state.loaded.value).toBe(false)
    await state.load()
    expect(state.items.value).toHaveLength(1)
    await state.load()
    expect(state.items.value).toEqual([])
    expect(state.unread.value).toBe(0)
  })
  it('超过 80 条分批标记，失败时保留已完成批次状态', async () => {
    const ids = Array.from({ length: 100 }, (_, index) => index + 1)
    mocks.page.mockResolvedValueOnce(page(ids))
    mocks.read.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('第二批失败'))
    const state = mount()
    await flush()
    expect(await state.read(ids)).toBe(false)
    expect(mocks.read.mock.calls[0]![1]).toHaveLength(80)
    expect(mocks.read.mock.calls[1]![1]).toHaveLength(20)
    expect(state.items.value.filter((item) => item.read)).toHaveLength(80)
    expect(state.reading.value).toBe(false)
  })
})
