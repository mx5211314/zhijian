import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useNotificationPreferenceStore } from './notification-preferences'

const mocks = vi.hoisted(() => ({ attention: vi.fn() }))
vi.mock('../lib/notification-preferences', () => ({ notificationPreferences: { attention: mocks.attention } }))
beforeEach(() => { setActivePinia(createPinia()); vi.resetAllMocks() })
describe('提醒角标与账号隔离', () => {
  it('只合计服务端允许的提醒，关闭提醒后清除角标', async () => {
    const store = useNotificationPreferenceStore()
    mocks.attention.mockResolvedValueOnce({ responseIds: [1], occasionIds: [2, 3], announcementCount: 4 })
    await store.refresh(); expect(store.total).toBe(7)
    mocks.attention.mockResolvedValueOnce({ responseIds: [], occasionIds: [], announcementCount: 0 })
    await store.refresh(); expect(store.total).toBe(0)
  })
  it('请求失败时收起无法确认权限的角标，恢复后允许重新载入', async () => {
    const store = useNotificationPreferenceStore()
    mocks.attention.mockResolvedValueOnce({ responseIds: [9], occasionIds: [], announcementCount: 0 })
    await store.refresh()
    mocks.attention.mockRejectedValueOnce(new Error('offline')); await store.refresh()
    expect(store.total).toBe(0); expect(store.error).toBe(true)
    mocks.attention.mockResolvedValueOnce({ responseIds: [10], occasionIds: [], announcementCount: 0 }); await store.refresh()
    expect(store.total).toBe(1); expect(store.error).toBe(false)
  })
  it('退出或切换账号后，迟到的旧响应不能恢复角标和消息标识', async () => {
    let finish!: (value: unknown) => void
    mocks.attention.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const store = useNotificationPreferenceStore(), request = store.refresh()
    store.reset(); finish({ responseIds: [12], occasionIds: [13], announcementCount: 99 }); await request
    expect(store.total).toBe(0); expect(store.loaded).toBe(false); expect(store.attention.responseIds).toEqual([])
  })
  it('快速刷新时后一次结果优先，旧错误不能清除新角标', async () => {
    let fail!: (reason: Error) => void
    mocks.attention.mockReturnValueOnce(new Promise((_, reject) => { fail = reject }))
    const store = useNotificationPreferenceStore(), old = store.refresh()
    mocks.attention.mockResolvedValueOnce({ responseIds: [15], occasionIds: [], announcementCount: 1 }); await store.refresh()
    fail(new Error('old')); await old
    expect(store.total).toBe(2); expect(store.error).toBe(false)
  })
})
