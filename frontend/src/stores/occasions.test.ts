import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useOccasionStore } from './occasions'
const mocks = vi.hoisted(() => ({ list: vi.fn(), read: vi.fn() }))
vi.mock('../lib/api', () => ({ api: { occasionNotices: mocks.list, readOccasionNotices: mocks.read }, errorMessage: (e: Error) => e.message }))
beforeEach(() => { setActivePinia(createPinia()); vi.resetAllMocks() })
describe('活动与纪念日通知', () => {
  it('只将当前提交的通知标记已读', async () => {
    mocks.list.mockResolvedValue([{ id: 1, read: false }, { id: 2, read: false }])
    const store = useOccasionStore(); await store.load(); expect(store.unread).toBe(2)
    await store.read([1]); expect(mocks.read).toHaveBeenCalledWith([1]); expect(store.unread).toBe(1)
  })
  it('切换账号后迟到的列表不会泄露旧账号通知', async () => {
    let finish!: (rows: unknown[]) => void
    mocks.list.mockReturnValue(new Promise(done => { finish = done }))
    const store = useOccasionStore(), pending = store.load(); store.reset()
    finish([{ id: 1, read: false }]); await pending; expect(store.items).toEqual([]); expect(store.unread).toBe(0)
  })
  it('失去权限或读取失败清除私密缓存，重试可恢复', async () => {
    mocks.list.mockResolvedValueOnce([{ id: 1, read: false }]).mockRejectedValueOnce(new Error('不可读取'))
    const store = useOccasionStore(); await store.load(); await store.load()
    expect(store.items).toEqual([]); expect(store.error).toBe('不可读取')
    mocks.list.mockResolvedValueOnce([]); await store.load(); expect(store.error).toBe('')
  })
})
