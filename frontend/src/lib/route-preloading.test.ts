import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  home: vi.fn(), profile: vi.fn(), circles: vi.fn(), notifications: vi.fn(), offline: vi.fn(),
  schedule: vi.fn(), user: { id: 1 } as { id: number } | null,
}))
vi.mock('../stores/auth', () => ({ useAuthStore: () => ({ user: mocks.user, contentHidden: false }) }))
vi.mock('./idle-preload', () => ({ scheduleIdlePreloads: mocks.schedule }))
vi.mock('./pwa', () => ({ prepareOfflineWriting: mocks.offline }))
vi.mock('./route-pages', () => ({
  loadHomePage: mocks.home, loadProfilePage: mocks.profile, loadCirclesPage: mocks.circles,
  loadNotificationsPage: mocks.notifications,
}))
beforeEach(() => { vi.resetAllMocks(); mocks.schedule.mockReturnValue(vi.fn()) })
afterEach(() => vi.restoreAllMocks())

it('常用导航预加载在离线写作准备之前', async () => {
  const { initializeRoutePreloading } = await import('./route-preloading')
  initializeRoutePreloading({ beforeEach: vi.fn(), afterEach: vi.fn() } as never)
  const tasks = mocks.schedule.mock.calls[0]![0] as { load: () => Promise<unknown> }[]
  expect(tasks.map(task => task.load)).toEqual([mocks.profile, mocks.circles, mocks.home, mocks.notifications, mocks.offline])
})
