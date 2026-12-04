import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import 'vue-router'

const mocks = vi.hoisted(() => ({
  user: { id: 1 } as { id: number } | null,
  initialize: vi.fn(), status: vi.fn(), capabilities: vi.fn(), leave: vi.fn(),
  home: vi.fn(), circles: vi.fn(), profile: vi.fn(),
}))
vi.mock('vue-router', async (original) => {
  const actual = await original<typeof import('vue-router')>()
  return { ...actual, createWebHistory: actual.createMemoryHistory }
})
vi.mock('./stores/auth', () => ({ useAuthStore: () => ({ user: mocks.user, initialize: mocks.initialize }) }))
vi.mock('./stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: vi.fn() }) }))
vi.mock('./lib/api', () => ({ api: { preservationStatus: mocks.status, adminCapabilities: mocks.capabilities } }))
vi.mock('./lib/unsaved-changes', () => ({ allowEditorNavigation: mocks.leave }))
vi.mock('./lib/local-drafts', () => ({ writingOwner: () => null }))
vi.mock('./lib/browsing-memory', () => ({ readBrowsingEntry: () => null }))
vi.mock('./lib/support-context', () => ({ rememberSupportNavigation: vi.fn() }))
vi.mock('./views/LoginView.vue', () => ({ default: { name: 'TestLogin' } }))
vi.mock('./lib/route-pages', () => ({
  loadHomePage: mocks.home, loadCirclesPage: mocks.circles, loadProfilePage: mocks.profile,
  loadNotificationsPage: () => Promise.resolve({ default: { name: 'TestNotifications' } }),
  loadRelationshipPage: () => Promise.resolve({ default: { name: 'TestRelationships' } }),
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('document', { title: '' })
  vi.stubGlobal('window', { dispatchEvent: vi.fn() })
  mocks.user = { id: 1 }
  mocks.initialize.mockResolvedValue(undefined)
  mocks.leave.mockResolvedValue(true)
  mocks.status.mockResolvedValue({ state: 'ACTIVE' })
  mocks.capabilities.mockResolvedValue({ canManage: true })
  mocks.home.mockResolvedValue({ default: { name: 'TestHome' } })
  mocks.circles.mockResolvedValue({ default: { name: 'TestCircles' } })
  mocks.profile.mockResolvedValue({ default: { name: 'TestProfile' } })
})
afterEach(() => vi.unstubAllGlobals())

describe('导航等待与权限检查', () => {
  it('慢状态检查与目标模块并行，二者完成前不确认导航', async () => {
    const status = deferred<{ state: string }>()
    const module = deferred<{ default: { name: string } }>()
    mocks.status.mockReturnValue(status.promise)
    mocks.home.mockReturnValue(module.promise)
    const { router } = await import('./router')
    const navigation = router.push('/')
    await vi.waitFor(() => expect(mocks.home).toHaveBeenCalled())
    expect(mocks.status).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.matched).toHaveLength(0)
    module.resolve({ default: { name: 'TestHome' } })
    await Promise.resolve()
    expect(router.currentRoute.value.matched).toHaveLength(0)
    status.resolve({ state: 'ACTIVE' })
    await navigation
    expect(router.currentRoute.value.path).toBe('/')
    expect(router.currentRoute.value.matched).toHaveLength(1)
  })

  it('首次校验后内部连续切换不串行增加状态往返', async () => {
    const { router } = await import('./router')
    await router.push('/')
    await router.push('/circles')
    await router.push('/profile')
    expect(mocks.status).toHaveBeenCalledOnce()
  })

  it('从公开入口再次进入业务页面仍重新校验', async () => {
    const { router } = await import('./router')
    await router.push('/')
    await router.push('/login')
    await router.push('/circles')
    expect(mocks.status).toHaveBeenCalledTimes(2)
  })

  it('从长期保存页面恢复业务页面仍重新校验', async () => {
    const { router } = await import('./router')
    router.addRoute({ path: '/preservation', component: { name: 'TestPreservation' } })
    await router.push('/preservation')
    await router.push('/profile')
    expect(mocks.status).toHaveBeenCalledOnce()
  })

  it('服务端已标记受限后不允许打开目标页，恢复入口不被编辑拦截', async () => {
    const { router } = await import('./router')
    const { accountRestricted } = await import('./lib/account-access')
    router.addRoute({ path: '/preservation', component: { name: 'TestPreservation' } })
    await router.push('/')
    mocks.leave.mockResolvedValue(false)
    accountRestricted.value = true
    await router.push('/profile')
    expect(router.currentRoute.value.path).toBe('/preservation')
    expect(mocks.profile).not.toHaveBeenCalled()
  })

  it('业务内部进入管理页也必须等待实时状态检查', async () => {
    const { router } = await import('./router')
    const load = vi.fn().mockResolvedValue({ default: { name: 'TestAdmin' } })
    router.addRoute({ path: '/test-admin', component: load, meta: { admin: true } })
    await router.push('/')
    const status = deferred<{ state: string }>()
    mocks.status.mockReturnValue(status.promise)
    const navigation = router.push('/test-admin')
    await vi.waitFor(() => expect(mocks.status).toHaveBeenCalledTimes(2))
    expect(load).not.toHaveBeenCalled()
    status.resolve({ state: 'ACTIVE' })
    await navigation
    expect(load).toHaveBeenCalledOnce()
  })

  it('受限账号仍跳到长期保存模式，不挂载已预取的目标页', async () => {
    const { router } = await import('./router')
    router.addRoute({ path: '/preservation', component: { name: 'TestPreservation' } })
    mocks.status.mockResolvedValue({ state: 'PAUSED' })
    await router.push('/circles')
    expect(router.currentRoute.value.path).toBe('/preservation')
    expect(mocks.circles).toHaveBeenCalled()
  })

  it('取消离开编辑页时不发状态请求或预取目标模块', async () => {
    mocks.leave.mockResolvedValue(false)
    const { router } = await import('./router')
    await router.push('/circles')
    expect(mocks.circles).not.toHaveBeenCalled()
    expect(mocks.status).not.toHaveBeenCalled()
    expect(router.currentRoute.value.matched).toHaveLength(0)
  })

  it('未登录不预取受保护页面', async () => {
    mocks.user = null
    const { router } = await import('./router')
    await router.push('/circles')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(mocks.circles).not.toHaveBeenCalled()
    expect(mocks.status).not.toHaveBeenCalled()
  })

  it('管理模块仍等待状态和管理能力检查', async () => {
    const { router } = await import('./router')
    const load = vi.fn().mockResolvedValue({ default: { name: 'TestAdmin' } })
    router.addRoute({ path: '/test-admin', component: load, meta: { admin: true } })
    const capabilities = deferred<{ canManage: boolean }>()
    mocks.capabilities.mockReturnValue(capabilities.promise)
    const navigation = router.push('/test-admin')
    await vi.waitFor(() => expect(mocks.capabilities).toHaveBeenCalledOnce())
    expect(load).not.toHaveBeenCalled()
    capabilities.resolve({ canManage: true })
    await navigation
    expect(load).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.path).toBe('/test-admin')
  })
})
