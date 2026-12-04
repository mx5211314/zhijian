import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useNoticeStore } from './notice'
const mocks = vi.hoisted(() => ({ summary: vi.fn(), capability: vi.fn() }))
vi.mock('../lib/api', () => ({
  api: { announcementSummary: mocks.summary, adminCapabilities: mocks.capability },
  errorMessage: (error: Error) => error.message,
}))
beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  mocks.summary.mockResolvedValue({ items: [], unreadCount: 0 })
  mocks.capability.mockResolvedValue({ canManage: false })
})
describe('公告摘要与管理能力隔离', () => {
  it('阅读更新记录不会扣除另一条真正待处理通知的计数', async () => {
    mocks.summary.mockResolvedValueOnce({ items: [
      { id: 1, revision: 1, read: false, requiresAttention: false },
      { id: 2, revision: 1, read: false, requiresAttention: true },
    ], unreadCount: 1 })
    const store = useNoticeStore()
    await store.load()
    store.markRead(1, 1)
    expect(store.items[0]?.read).toBe(true)
    expect(store.unread).toBe(1)
    store.markRead(2, 1)
    expect(store.unread).toBe(0)
  })
  it('公告失败不改变成功取得的权限，权限失败不丢公告', async () => {
    const store = useNoticeStore()
    mocks.summary.mockRejectedValueOnce(new Error('公告502'))
    mocks.capability.mockResolvedValueOnce({ canManage: true })
    await store.load()
    expect(store.canManage).toBe(true)
    expect(store.error).toBe('公告502')
    mocks.summary.mockResolvedValueOnce({
      items: [{ id: 1, revision: 1, read: false }],
      unreadCount: 1,
    })
    mocks.capability.mockRejectedValueOnce(new Error('权限502'))
    await store.load()
    expect(store.items).toHaveLength(1)
    expect(store.canManage).toBe(false)
    expect(store.unread).toBe(1)
  })
  it('退出后迟到的摘要和权限不能恢复旧账号状态', async () => {
    let done!: (result: unknown) => void
    mocks.summary.mockReturnValueOnce(
      new Promise((resolve) => {
        done = resolve
      }),
    )
    const store = useNoticeStore()
    const loading = store.load()
    store.reset()
    done({ items: [{ id: 7 }], unreadCount: 9 })
    await loading
    expect(store.items).toEqual([])
    expect(store.unread).toBe(0)
    expect(store.canManage).toBe(false)
  })
  it('只对当前版本标记已读，同一条不会重复减计数', async () => {
    mocks.summary.mockResolvedValueOnce({
      items: [{ id: 1, revision: 3, read: false }],
      unreadCount: 1,
    })
    const store = useNoticeStore()
    await store.load()
    store.markRead(1, 2)
    expect(store.unread).toBe(1)
    store.markRead(1, 3)
    store.markRead(1, 3)
    expect(store.unread).toBe(0)
  })
})
