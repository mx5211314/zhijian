import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError } from 'axios'
import { useSpaceStore } from './space'

const api = vi.hoisted(() => ({ circles: vi.fn(), notificationsPage: vi.fn(), archivedCirclesPage: vi.fn() }))
vi.mock('../lib/api', () => ({ api, errorMessage: (cause: Error) => cause.message }))
vi.mock('../lib/list-loading', async (original) => ({ ...await original<object>(), afterListPaint: async () => {} }))
const notice = (id: number, read = false) => ({ id, read })
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  api.circles.mockResolvedValue([])
  api.notificationsPage.mockResolvedValue({ items: [], unreadCount: 0 })
  api.archivedCirclesPage.mockResolvedValue({ items: [] })
})
describe('分页列表的独立加载与并发已读', () => {
  it('后续页使用服务端总数，不能重复扣减首屏已读', async () => {
    const space = useSpaceStore()
    api.notificationsPage.mockResolvedValueOnce({ items: [notice(9), notice(8)], nextCursor: 8, unreadCount: 4 })
    await space.loadResponses()
    space.markResponsesRead([9])
    expect(space.unread).toBe(3)
    api.notificationsPage.mockResolvedValueOnce({ items: [notice(8), notice(7), notice(6)], unreadCount: 3 })
    await space.loadResponses(true)
    expect(space.notifications.map(item => item.id)).toEqual([9, 8, 7, 6])
    expect(space.unread).toBe(3)
    expect(space.responsesCursor).toBeUndefined()
  })
  it('后页请求期间确认首屏已读，迟到快照不能把红点加回', async () => {
    const space = useSpaceStore()
    api.notificationsPage.mockResolvedValueOnce({ items: [notice(9)], nextCursor: 9, unreadCount: 3 })
    await space.loadResponses()
    const page = deferred<{ items: ReturnType<typeof notice>[]; unreadCount: number }>()
    api.notificationsPage.mockReturnValueOnce(page.promise)
    const pending = space.loadResponses(true)
    space.markResponsesRead([9])
    page.resolve({ items: [notice(8), notice(7)], unreadCount: 3 })
    await pending
    expect(space.unread).toBe(2)
    expect(space.notifications[0]?.read).toBe(true)
  })
  it('独立分类中读取的后页通知只扣减一次，刷新快照也保持已读', async () => {
    const space = useSpaceStore()
    api.notificationsPage.mockResolvedValueOnce({ items: [notice(9)], unreadCount: 3 })
    await space.loadResponses()
    space.markResponsesRead([7, 7])
    space.markResponsesRead([7])
    expect(space.unread).toBe(2)
    api.notificationsPage.mockResolvedValueOnce({ items: [notice(9), notice(7)], unreadCount: 3 })
    await space.loadResponses()
    expect(space.notifications.find(item => item.id === 7)?.read).toBe(true)
    expect(space.unread).toBe(2)
  })
  it('新请求取消旧请求，退出清理后旧响应不能恢复私密内容', async () => {
    const space = useSpaceStore()
    const old = deferred<{ items: ReturnType<typeof notice>[]; unreadCount: number }>()
    api.notificationsPage.mockReturnValueOnce(old.promise)
    const first = space.loadResponses()
    const signal = api.notificationsPage.mock.calls[0]![1] as AbortSignal
    api.notificationsPage.mockResolvedValueOnce({ items: [notice(8)], unreadCount: 1 })
    await space.loadResponses()
    expect(signal.aborted).toBe(true)
    space.reset()
    old.resolve({ items: [notice(9)], unreadCount: 9 })
    await first
    expect(space.notifications).toEqual([])
    expect(space.responsesLoaded).toBe(false)
  })
  it('网络错误保留已加载通知，权限失效立即清理', async () => {
    const space = useSpaceStore()
    api.notificationsPage.mockResolvedValueOnce({ items: [notice(9)], nextCursor: 9, unreadCount: 1 })
    await space.loadResponses()
    api.notificationsPage.mockRejectedValueOnce(new Error('临时失败'))
    await expect(space.loadResponses(true)).rejects.toThrow('临时失败')
    expect(space.notifications).toHaveLength(1)
    expect(space.responsesCursor).toBe(9)
    const denied = new AxiosError('权限变化')
    Object.assign(denied, { response: { status: 403 } })
    api.notificationsPage.mockRejectedValueOnce(denied)
    await expect(space.loadResponses(true)).rejects.toThrow('权限变化')
    expect(space.notifications).toEqual([])
    expect(space.responsesCursor).toBeUndefined()
    expect(space.unread).toBe(0)
  })
  it('通知和归档仍在等待时，圈子已提交且主加载态已结束', async () => {
    const space = useSpaceStore()
    const notifications = deferred<{ items: never[]; unreadCount: number }>()
    const archived = deferred<{ items: never[] }>()
    api.circles.mockResolvedValueOnce([{ id: 4 }])
    api.notificationsPage.mockReturnValueOnce(notifications.promise)
    api.archivedCirclesPage.mockReturnValueOnce(archived.promise)
    const pending = space.load()
    await vi.waitFor(() => expect(space.loading).toBe(false))
    expect(space.circles.map(item => item.id)).toEqual([4])
    expect(space.responsesLoading).toBe(true)
    notifications.resolve({ items: [], unreadCount: 0 })
    archived.resolve({ items: [] })
    await pending
  })
})
