import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitForAppStyles } from './app-styles'
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
describe('样式缺失时不展示无样式页面', () => {
  function setup(value: () => string) {
    vi.stubGlobal('document', { documentElement: {} })
    vi.stubGlobal('window', { setTimeout })
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: value }))
  }
  it('样式已经准备好立即完成', async () => {
    setup(() => '1')
    await expect(waitForAppStyles()).resolves.toBeUndefined()
  })
  it('等待样式下载后才允许挂载', async () => {
    vi.useFakeTimers()
    let loaded = false
    setup(() => (loaded ? '1' : ''))
    let completed = false
    const wait = waitForAppStyles(1000).then(() => {
      completed = true
    })
    await vi.advanceTimersByTimeAsync(160)
    expect(completed).toBe(false)
    loaded = true
    await vi.advanceTimersByTimeAsync(80)
    await wait
    expect(completed).toBe(true)
  })
  it('CSS 一直失败会进入重试而不是永久白屏或超大 SVG', async () => {
    vi.useFakeTimers()
    setup(() => '')
    const wait = expect(waitForAppStyles(200)).rejects.toThrow('APP_STYLES_UNAVAILABLE')
    await vi.advanceTimersByTimeAsync(300)
    await wait
  })
})
