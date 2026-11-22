import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ mount: vi.fn(), ready: vi.fn() }))
vi.mock('vue', () => ({
  createApp: () => {
    const app = { use: () => app, mount: state.mount }
    return app
  },
}))
vi.mock('pinia', () => ({ createPinia: vi.fn() }))
vi.mock('./App.vue', () => ({ default: {} }))
vi.mock('./router', () => ({ router: { isReady: state.ready } }))

describe('首次路由准备后才挂载页面', () => {
  const startup = { hidden: true, remove: vi.fn() }
  const message = { textContent: '' }
  const retry = { hidden: true, addEventListener: vi.fn() }
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    vi.clearAllMocks()
    startup.hidden = true
    retry.hidden = true
    vi.stubGlobal('document', {
      getElementById: (id: string) =>
        ({ startup, 'startup-message': message, 'startup-retry': retry })[id],
    })
    vi.stubGlobal('window', { setTimeout, location: { reload: vi.fn() } })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it('慢加载只显示中性状态，不挂载业务页面', async () => {
    let resolve!: () => void
    state.ready.mockReturnValue(
      new Promise<void>((done) => {
        resolve = done
      }),
    )
    await import('./main')
    expect(startup.hidden).toBe(true)
    vi.advanceTimersByTime(500)
    expect(startup.hidden).toBe(false)
    expect(state.mount).not.toHaveBeenCalled()
    resolve()
    await Promise.resolve()
  })
  it('鉴权等待期间不展示业务外壳，完成后挂载一次', async () => {
    let resolve!: () => void
    state.ready.mockReturnValue(
      new Promise<void>((done) => {
        resolve = done
      }),
    )
    await import('./main')
    expect(state.mount).not.toHaveBeenCalled()
    resolve()
    await Promise.resolve()
    expect(state.mount).toHaveBeenCalledExactlyOnceWith('#app')
    expect(startup.remove).toHaveBeenCalledOnce()
  })
  it('首次页面加载失败不挂载错误外壳，显示重试按钮', async () => {
    state.ready.mockRejectedValue(new Error('chunk failed'))
    await import('./main')
    await Promise.resolve()
    expect(state.mount).not.toHaveBeenCalled()
    expect(startup.hidden).toBe(false)
    expect(retry.hidden).toBe(false)
    expect(message.textContent).toContain('重试')
  })
})
