import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canPreload, scheduleIdlePreloads } from './idle-preload'

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', { setTimeout, clearTimeout })
  vi.stubGlobal('navigator', { onLine: true, connection: { effectiveType: '4g' } })
  vi.stubGlobal('document', { visibilityState: 'visible' })
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('路由空闲预加载', () => {
  it('首屏不下载，逐项等待空闲，已完成模块不再重复加载', async () => {
    const one = vi.fn().mockResolvedValue({}), two = vi.fn().mockResolvedValue({})
    const completed = new Set<() => Promise<unknown>>()
    scheduleIdlePreloads([{ load: one }, { load: two }], completed)
    expect(one).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1500)
    expect(one).toHaveBeenCalledOnce(); expect(two).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1500)
    expect(two).toHaveBeenCalledOnce()
    scheduleIdlePreloads([{ load: one }, { load: two }], completed)
    await vi.advanceTimersByTimeAsync(5000)
    expect(one).toHaveBeenCalledOnce(); expect(two).toHaveBeenCalledOnce()
  })
  it.each([
    { onLine: false }, { onLine: true, connection: { saveData: true } },
    { onLine: true, connection: { effectiveType: '2g' } },
    { onLine: true, connection: { effectiveType: '3g' } },
  ])('离线、节省流量与慢速网络不预下载 %j', async navigator => {
    vi.stubGlobal('navigator', navigator)
    const load = vi.fn().mockResolvedValue({})
    const stop = scheduleIdlePreloads([{ load }])
    await vi.advanceTimersByTimeAsync(6000)
    expect(canPreload()).toBe(false); expect(load).not.toHaveBeenCalled()
    stop()
  })
  it('后台暂停，回到前台恢复；执行前重新检查登录状态', async () => {
    const doc = { visibilityState: 'hidden' }; vi.stubGlobal('document', doc)
    const load = vi.fn().mockResolvedValue({}), forbidden = vi.fn()
    scheduleIdlePreloads([{ load }, { load: forbidden, allowed: () => false }])
    await vi.advanceTimersByTimeAsync(3000); expect(load).not.toHaveBeenCalled()
    doc.visibilityState = 'visible'
    await vi.advanceTimersByTimeAsync(3000)
    expect(load).toHaveBeenCalledOnce(); expect(forbidden).not.toHaveBeenCalled()
  })
  it('原生空闲回调可取消，导航不会留下后台下载', async () => {
    const cancelIdleCallback = vi.fn(), requestIdleCallback = vi.fn(() => 42)
    vi.stubGlobal('window', { setTimeout, clearTimeout, requestIdleCallback, cancelIdleCallback })
    const load = vi.fn()
    const cancel = scheduleIdlePreloads([{ load }])
    await vi.advanceTimersByTimeAsync(1500)
    expect(requestIdleCallback).toHaveBeenCalledOnce()
    cancel(); expect(cancelIdleCallback).toHaveBeenCalledWith(42)
    expect(load).not.toHaveBeenCalled()
  })
  it('取消进行中的队列且吞掉预加载失败，实际导航仍可重试', async () => {
    const failed = vi.fn().mockRejectedValue(new Error('offline'))
    const next = vi.fn().mockResolvedValue({})
    const cancel = scheduleIdlePreloads([{ load: failed }, { load: next }])
    await vi.advanceTimersByTimeAsync(1500)
    cancel(); await vi.advanceTimersByTimeAsync(6000)
    expect(failed).toHaveBeenCalledOnce(); expect(next).not.toHaveBeenCalled()
  })
})
