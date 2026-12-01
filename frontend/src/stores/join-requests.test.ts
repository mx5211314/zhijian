import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useJoinRequestStore } from './join-requests'
const mocks = vi.hoisted(() => ({ summary: vi.fn() }))
vi.mock('../lib/api', () => ({
  api: { joinSummary: mocks.summary },
  errorMessage: (error: Error) => error.message,
}))
beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
})
describe('入圈申请提醒隔离', () => {
  it('待审批与本人结果合并计数，故障保留已有提醒并允许重试', async () => {
    const store = useJoinRequestStore()
    mocks.summary.mockResolvedValueOnce({
      pendingCount: 2,
      resultCount: 1,
      pending: [{ id: 3 }],
      results: [{ id: 4 }],
    })
    await store.load()
    expect(store.total).toBe(3)
    mocks.summary.mockRejectedValueOnce(new Error('请求失败'))
    await store.load()
    expect(store.error).toBe('请求失败')
    expect(store.total).toBe(3)
    mocks.summary.mockResolvedValueOnce({
      pendingCount: 0,
      resultCount: 0,
      pending: [],
      results: [],
    })
    await store.load()
    expect(store.total).toBe(0)
    expect(store.error).toBe('')
  })
  it('退出或切换账号后，迟到的响应不能恢复旧申请人资料', async () => {
    let done!: (value: unknown) => void
    mocks.summary.mockReturnValueOnce(
      new Promise((resolve) => {
        done = resolve
      }),
    )
    const store = useJoinRequestStore(),
      pending = store.load()
    store.reset()
    done({ pendingCount: 9, resultCount: 1, pending: [{ id: 3 }], results: [{ id: 4 }] })
    await pending
    expect(store.total).toBe(0)
    expect(store.summary.pending).toEqual([])
    expect(store.loading).toBe(false)
  })
})
