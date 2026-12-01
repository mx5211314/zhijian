import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useNotificationUnreadStore } from './notification-unread'

const mocks = vi.hoisted(() => ({ summary: vi.fn(), read: vi.fn() }))
vi.mock('../lib/notification-unread', () => ({ notificationUnread: mocks }))
function snapshot(comments = 123, announcements = 4) {
  return { total: comments + announcements + 6, categories: { items: 1, capsules: 2, occasions: 0, requests: 0, comments, mentions: 0, contributions: 0, activities: 3, security: 0, announcements, responses: comments } }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
beforeEach(() => { setActivePinia(createPinia()); vi.resetAllMocks(); mocks.summary.mockResolvedValue(snapshot()) })
describe('统一未读统计与分类已读', () => {
  it('总数包含所有分类，朋友互动聚合不重复计算', async () => {
    const store = useNotificationUnreadStore()
    await store.refresh()
    expect(store.total).toBe(133)
    expect(store.responses).toBe(123)
    expect(store.loaded).toBe(true)
  })
  it('后台读取失败保留最后成功数字，重试可恢复', async () => {
    const store = useNotificationUnreadStore()
    await store.refresh()
    mocks.summary.mockRejectedValueOnce(new Error('断网'))
    await store.refresh()
    expect(store.total).toBe(133); expect(store.error).toBe(true)
    await store.refresh(); expect(store.error).toBe(false)
  })
  it('晚到的旧请求不能覆盖较新数字，退出立即清零', async () => {
    const store = useNotificationUnreadStore(), old = deferred<ReturnType<typeof snapshot>>()
    mocks.summary.mockReturnValueOnce(old.promise)
    const pending = store.refresh()
    await store.refresh()
    old.resolve(snapshot(1)); await pending
    expect(store.counts.comments).toBe(123)
    const later = deferred<ReturnType<typeof snapshot>>()
    mocks.summary.mockReturnValueOnce(later.promise)
    const loading = store.refresh(); store.reset(); later.resolve(snapshot()); await loading
    expect(store.total).toBe(0); expect(store.loaded).toBe(false)
  })
  it('分类已读隔离其他分类，刷新保留提交期间新来的通知', async () => {
    const store = useNotificationUnreadStore()
    await store.refresh()
    mocks.read.mockResolvedValue({ category: 'comments', markedCount: 123, ids: [1, 2], announcements: [] })
    mocks.summary.mockResolvedValue(snapshot(1))
    await store.readCategory('comments')
    await vi.waitFor(() => expect(store.counts.comments).toBe(1))
    expect(store.counts.announcements).toBe(4)
    expect(store.total).toBe(11)
    expect(mocks.read).toHaveBeenCalledExactlyOnceWith('comments')
  })
  it('提交时禁止重复写入与旧计数覆盖', async () => {
    const store = useNotificationUnreadStore(), read = deferred<{ category: 'comments'; markedCount: number; ids: number[]; announcements: [] }>()
    await store.refresh(); mocks.read.mockReturnValue(read.promise)
    const pending = store.readCategory('comments')
    await store.readCategory('announcements'); await store.refresh()
    expect(mocks.read).toHaveBeenCalledTimes(1)
    expect(mocks.summary).toHaveBeenCalledTimes(1)
    read.resolve({ category: 'comments', markedCount: 123, ids: [], announcements: [] }); await pending
  })
  it('退出期间的已读响应不会污染新账号或触发旧账号刷新', async () => {
    const store = useNotificationUnreadStore(), read = deferred<{ category: 'comments'; markedCount: number; ids: number[]; announcements: [] }>()
    await store.refresh(); mocks.read.mockReturnValue(read.promise)
    const pending = store.readCategory('comments'); store.reset()
    read.resolve({ category: 'comments', markedCount: 123, ids: [1], announcements: [] }); await pending
    expect(store.total).toBe(0); expect(store.lastRead).toBeUndefined()
    expect(mocks.summary).toHaveBeenCalledTimes(1)
  })
  it('写入失败不假报成功，不修改已知数字，允许再试', async () => {
    const store = useNotificationUnreadStore()
    await store.refresh(); mocks.read.mockRejectedValue(new Error('保存失败'))
    await expect(store.readCategory('comments')).rejects.toThrow('保存失败')
    expect(store.marking).toBeUndefined(); expect(store.lastRead).toBeUndefined()
    expect(store.counts.comments).toBe(123)
  })
})
