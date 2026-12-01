import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { nextTick, reactive } from 'vue'
import { useHomepageStore } from './homepage'
import type { HomepagePreferences, HomepageRecentPost } from '../types'
import { businessActivityEnabled } from '../lib/business-activity'

const mocks = vi.hoisted(() => ({
  auth: { user: null as { id: number } | null, contentHidden: false },
  homepagePreferences: vi.fn(), homepageRecent: vi.fn(),
  saveHomepagePreferences: vi.fn(), recordHomepageRecent: vi.fn(),
}))
vi.mock('./auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('../lib/api', () => ({ api: mocks, errorMessage: (cause: Error) => cause.message }))
vi.mock('../lib/list-loading', () => ({ afterListPaint: async () => {} }))
const defaults = (): HomepagePreferences => ({ favoriteCircleIds: [], circleId: null, kind: 'ALL', density: 'COMPACT' })
const item = (postId: number): HomepageRecentPost => ({ postId, title: '记录 ' + postId, snippet: '正文', kind: 'NOTE' })
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
async function settle() { for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick() } }
let pinia: ReturnType<typeof createPinia>
beforeEach(() => {
  businessActivityEnabled.value = true
  pinia = createPinia(); setActivePinia(pinia); vi.resetAllMocks(); vi.useFakeTimers()
  mocks.auth = reactive({ user: null as { id: number } | null, contentHidden: false })
  mocks.homepagePreferences.mockResolvedValue(defaults())
  mocks.homepageRecent.mockResolvedValue([])
  mocks.saveHomepagePreferences.mockImplementation(async (preferences: HomepagePreferences) => preferences)
  mocks.recordHomepageRecent.mockResolvedValue(undefined)
})
afterEach(() => { disposePinia(pinia); vi.useRealTimers() })

describe('首页偏好与最近浏览', () => {
  it('登录和受限路由期间不读取偏好，切入普通页面再恢复', async () => {
    mocks.auth.user = { id: 1 }; businessActivityEnabled.value = false
    const store = useHomepageStore(); await store.load()
    expect(mocks.homepagePreferences).not.toHaveBeenCalled()
    businessActivityEnabled.value = true; await settle()
    expect(store.ready).toBe(true); expect(mocks.homepagePreferences).toHaveBeenCalledOnce()
    businessActivityEnabled.value = false
    expect(store.ready).toBe(false); expect(store.recent).toEqual([])
  })
  it('最近浏览慢或失败都不阻塞首页偏好就绪', async () => {
    const recent = deferred<HomepageRecentPost[]>()
    mocks.homepageRecent.mockReturnValueOnce(recent.promise)
    mocks.auth.user = { id: 1 }
    const store = useHomepageStore(); await settle()
    expect(store.ready).toBe(true)
    expect(store.loading).toBe(false)
    recent.reject(new Error('摘要加载失败')); await settle()
    expect(store.ready).toBe(true)
    expect(store.error).toBe('')
  })
  it('未登录不请求，读取完成前不能覆盖服务端偏好', async () => {
    const store = useHomepageStore()
    store.setFilter({ density: 'LARGE' })
    expect(store.preferences.density).toBe('COMPACT')
    expect(mocks.homepagePreferences).not.toHaveBeenCalled()
    const pending = deferred<HomepagePreferences>()
    mocks.homepagePreferences.mockReturnValueOnce(pending.promise)
    mocks.auth.user = { id: 1 }
    store.toggleFavorite(9)
    expect(store.loading).toBe(true)
    expect(store.preferences.favoriteCircleIds).toEqual([])
    pending.resolve({ ...defaults(), density: 'LARGE', favoriteCircleIds: [9] }); await settle()
    expect(store.ready).toBe(true)
    expect(store.favorites.has(9)).toBe(true)
    expect(store.preferences.density).toBe('LARGE')
  })
  it('读取失败显示错误，允许重新加载', async () => {
    mocks.homepagePreferences.mockRejectedValueOnce(new Error('网络中断'))
    mocks.auth.user = { id: 1 }
    const store = useHomepageStore(); await settle()
    expect(store.ready).toBe(false); expect(store.error).toBe('网络中断')
    await store.load()
    expect(store.ready).toBe(true); expect(store.error).toBe('')
  })
  it('快速编辑合并保存，进行中的旧响应不能覆盖新选择', async () => {
    mocks.auth.user = { id: 1 }
    const store = useHomepageStore(); await settle()
    const first = deferred<HomepagePreferences>()
    mocks.saveHomepagePreferences.mockReturnValueOnce(first.promise)
    store.setFilter({ density: 'LARGE' }); store.toggleFavorite(8)
    await vi.advanceTimersByTimeAsync(260)
    expect(mocks.saveHomepagePreferences).toHaveBeenCalledTimes(1)
    const firstValue = { ...defaults(), density: 'LARGE' as const, favoriteCircleIds: [8] }
    expect(mocks.saveHomepagePreferences).toHaveBeenLastCalledWith(firstValue)
    store.setFilter({ density: 'COMPACT', circleId: 9 })
    await vi.advanceTimersByTimeAsync(260)
    expect(mocks.saveHomepagePreferences).toHaveBeenCalledTimes(1)
    first.resolve(firstValue); await settle()
    expect(mocks.saveHomepagePreferences).toHaveBeenCalledTimes(2)
    expect(store.preferences.density).toBe('COMPACT')
    expect(store.preferences.circleId).toBe(9)
    expect(store.notice).toBe('首页偏好已保存')
  })
  it('保存失败保留本次选择并可重试', async () => {
    mocks.auth.user = { id: 1 }
    const store = useHomepageStore(); await settle()
    mocks.saveHomepagePreferences.mockRejectedValueOnce(new Error('保存失败'))
    store.setFilter({ circleId: 7 }); await vi.advanceTimersByTimeAsync(260)
    expect(store.error).toBe('保存失败'); expect(store.preferences.circleId).toBe(7)
    store.scheduleSave(); await vi.advanceTimersByTimeAsync(260)
    expect(store.error).toBe(''); expect(store.notice).toBe('首页偏好已保存')
  })
  it('退出立即清空并取消待保存，换号后丢弃旧读取', async () => {
    const pending = deferred<HomepagePreferences>()
    mocks.homepagePreferences.mockReturnValueOnce(pending.promise)
    mocks.auth.user = { id: 1 }
    const store = useHomepageStore()
    mocks.auth.user = { id: 2 }; await settle()
    pending.resolve({ ...defaults(), circleId: 99, favoriteCircleIds: [99] }); await settle()
    expect(store.preferences).toEqual(defaults())
    store.setFilter({ density: 'LARGE' })
    store.recent = [item(99)]
    mocks.auth.contentHidden = true
    expect(store.preferences).toEqual(defaults()); expect(store.recent).toEqual([])
    await vi.advanceTimersByTimeAsync(500)
    expect(mocks.saveHomepagePreferences).not.toHaveBeenCalled()
  })
  it('退出后的保存结果不会恢复旧偏好和成功提示', async () => {
    mocks.auth.user = { id: 1 }
    const store = useHomepageStore(); await settle()
    const pending = deferred<HomepagePreferences>()
    mocks.saveHomepagePreferences.mockReturnValueOnce(pending.promise)
    store.setFilter({ density: 'LARGE' }); await vi.advanceTimersByTimeAsync(260)
    mocks.auth.contentHidden = true
    pending.resolve({ ...defaults(), density: 'LARGE' }); await settle()
    expect(store.preferences).toEqual(defaults()); expect(store.notice).toBe('')
  })
  it('最近浏览的旧刷新结果不能覆盖最新记录', async () => {
    mocks.auth.user = { id: 1 }
    const store = useHomepageStore(); await settle()
    const old = deferred<HomepageRecentPost[]>()
    mocks.homepageRecent.mockReturnValueOnce(old.promise)
    const first = store.record(1); await settle()
    mocks.homepageRecent.mockResolvedValueOnce([item(2), item(1)])
    await store.record(2)
    old.resolve([item(1)]); await first
    expect(store.recent.map(row => row.postId)).toEqual([2, 1])
  })
  it('同账号退出再登录后也丢弃上一会话的浏览结果', async () => {
    mocks.auth.user = { id: 1 }
    const store = useHomepageStore(); await settle()
    const old = deferred<HomepageRecentPost[]>()
    mocks.homepageRecent.mockReturnValueOnce(old.promise)
    const first = store.record(1); await settle()
    mocks.auth.contentHidden = true
    mocks.auth.contentHidden = false; await settle()
    old.resolve([item(1)]); await first
    expect(store.recent).toEqual([])
  })
  it('浏览标记写入失败不影响正文，也不会虚构历史', async () => {
    mocks.auth.user = { id: 1 }
    const store = useHomepageStore(); await settle()
    mocks.recordHomepageRecent.mockRejectedValueOnce(new Error('已失去权限'))
    await expect(store.record(5)).resolves.toBeUndefined()
    expect(store.recent).toEqual([]); expect(store.error).toBe('')
  })
  it('权限变化刷新时立即移除旧摘要，失败后也不会恢复', async () => {
    mocks.auth.user = { id: 1 }
    const store = useHomepageStore(); await settle()
    store.recent = [item(4)]
    const pending = deferred<HomepageRecentPost[]>()
    mocks.homepageRecent.mockReturnValueOnce(pending.promise)
    const refresh = store.refreshRecent()
    expect(store.recent).toEqual([])
    pending.reject(new Error('网络中断')); await refresh
    expect(store.recent).toEqual([])
  })
})
