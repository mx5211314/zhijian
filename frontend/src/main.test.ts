import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ mount: vi.fn(), ready: vi.fn(), styles: vi.fn(), darkMode: false }))
vi.mock('vue', () => ({
  createApp: () => {
    const app = { use: () => app, mount: state.mount }
    return app
  },
}))
vi.mock('pinia', () => ({ createPinia: vi.fn() }))
vi.mock('./App.vue', () => ({ default: {} }))
vi.mock('./router', () => ({ router: { isReady: state.ready } }))
vi.mock('./lib/pwa', () => ({ initializePwa: vi.fn() }))
vi.mock('./lib/route-preloading', () => ({ initializeRoutePreloading: vi.fn() }))
vi.mock('./lib/app-styles', () => ({ waitForAppStyles: state.styles }))
vi.mock('./stores/accessibility', () => ({
  readAccessibilityPreferences: () => ({ darkMode: state.darkMode }),
}))
// 启动时序测试不编译样式；样式就绪由下方 getComputedStyle 桩明确控制。
vi.mock('./styles/theme.css', () => ({}))
vi.mock('./style.css', () => ({}))
vi.mock('./styles/content-organization.css', () => ({}))
vi.mock('./styles/circle-interactions.css', () => ({}))
vi.mock('./styles/occasions.css', () => ({}))
vi.mock('./styles/homepage-personalization.css', () => ({}))
vi.mock('./styles/accessibility.css', () => ({}))
vi.mock('./styles/touch.css', () => ({}))
vi.mock('./styles/announcement-reader.css', () => ({}))
vi.mock('./styles/capsules.css', () => ({}))
vi.mock('./styles/checklists.css', () => ({}))
vi.mock('./styles/circle-organization.css', () => ({}))
vi.mock('./styles/circle-welcome.css', () => ({}))
vi.mock('./styles/common-habits.css', () => ({}))
vi.mock('./styles/file-library.css', () => ({}))
vi.mock('./styles/filter-select.css', () => ({}))
vi.mock('./styles/footprints.css', () => ({}))
vi.mock('./styles/ledger.css', () => ({}))
vi.mock('./styles/memory-books.css', () => ({}))
vi.mock('./styles/memory-games.css', () => ({}))
vi.mock('./styles/memory-journey.css', () => ({}))
vi.mock('./styles/notification-unread.css', () => ({}))
vi.mock('./styles/post-detail.css', () => ({}))
vi.mock('./styles/relationships.css', () => ({}))
vi.mock('./styles/shared-items.css', () => ({}))
vi.mock('./styles/social.css', () => ({}))
vi.mock('./styles/publish-flow.css', () => ({}))
vi.mock('./styles/gallery-system.css', () => ({}))
vi.mock('./styles/gallery-navigation.css', () => ({}))
vi.mock('./styles/gallery-pages.css', () => ({}))
vi.mock('./styles/gallery-workspaces.css', () => ({}))
vi.mock('./styles/gallery-responsive.css', () => ({}))

describe('首次路由准备后才挂载页面', () => {
  const startup = { hidden: true, remove: vi.fn() }
  const message = { textContent: '', setAttribute: vi.fn() }
  const retry = { hidden: true, addEventListener: vi.fn() }
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    vi.clearAllMocks()
    startup.hidden = true
    retry.hidden = true
    state.darkMode = false
    vi.stubGlobal('document', {
      documentElement: { setAttribute: vi.fn() },
      getElementById: (id: string) =>
        ({ startup, 'startup-message': message, 'startup-retry': retry })[id],
    })
    vi.stubGlobal('window', { setTimeout, location: { reload: vi.fn() } })
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '1' }))
  })
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it('恢复深色偏好时先设置主题，再等待路由挂载', async () => {
    state.darkMode = true
    state.styles.mockResolvedValue(undefined)
    state.ready.mockReturnValue(new Promise<void>(() => {}))
    await import('./main')
    expect(document.documentElement.setAttribute).toHaveBeenCalledWith('data-between-dark', '')
    expect(state.mount).not.toHaveBeenCalled()
  })
  it('慢加载只显示中性状态，不挂载业务页面', async () => {
    state.styles.mockResolvedValue(undefined)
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
    await Promise.resolve()
    expect(state.mount).toHaveBeenCalledExactlyOnceWith('#app')
  })
  it('鉴权等待期间不展示业务外壳，完成后挂载一次', async () => {
    state.styles.mockResolvedValue(undefined)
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
    await Promise.resolve()
    expect(state.mount).toHaveBeenCalledExactlyOnceWith('#app')
    expect(startup.remove).toHaveBeenCalledOnce()
  })
  it('首次页面加载失败不挂载错误外壳，显示重试按钮', async () => {
    state.styles.mockResolvedValue(undefined)
    state.ready.mockRejectedValue(new Error('chunk failed'))
    await import('./main')
    await Promise.resolve()
    await Promise.resolve()
    expect(state.mount).not.toHaveBeenCalled()
    expect(startup.hidden).toBe(false)
    expect(retry.hidden).toBe(false)
    expect(message.textContent).toContain('重试')
    expect(message.setAttribute).toHaveBeenCalledWith('role', 'alert')
    expect(message.setAttribute).toHaveBeenCalledWith('aria-busy', 'false')
  })
})
