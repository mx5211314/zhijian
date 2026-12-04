import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createRenderer, h, nextTick, ssrContextKey, type Ref } from 'vue'
import AccountDevicesPanel from './AccountDevicesPanel.vue'
import SecurityEventsPanel from './SecurityEventsPanel.vue'
import AccountSecurityNotice from './AccountSecurityNotice.vue'
import type { LoginDevice, SecurityEvent, SecuritySummary } from '../lib/account-devices'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  revoke: vi.fn(),
  logoutOthers: vi.fn(),
  events: vi.fn(),
  read: vi.fn(),
  summary: vi.fn(),
  ask: vi.fn(),
  replace: vi.fn(),
  reset: vi.fn(),
  dispatch: vi.fn(),
  auth: { user: { id: 1 } as { id: number } | null, contentHidden: false },
}))
vi.mock('../lib/account-devices', () => ({
  accountDevices: mocks,
  securityDate: (input: string) => input,
}))
vi.mock('../lib/api', () => ({ errorMessage: (cause: Error) => cause.message }))
vi.mock('../stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ reset: mocks.reset }) }))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: mocks.replace }), useRoute: () => ({ path: '/' }) }))

const unmounts: (() => void)[] = []
const renderer = createRenderer<object, object>({
  patchProp: () => {},
  insert: () => {},
  remove: () => {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText: () => {},
  setElementText: () => {},
  parentNode: () => null,
  nextSibling: () => null,
})
type DeviceState = {
  devices: Ref<LoginDevice[]>
  loading: Ref<boolean>
  busy: Ref<string>
  error: Ref<string>
  message: Ref<string>
  load: () => Promise<void>
  revoke: (device: LoginDevice) => Promise<void>
  logoutOthers: () => Promise<void>
}
type EventState = {
  items: Ref<SecurityEvent[]>
  cursor: Ref<number | undefined>
  error: Ref<string>
  load: (more?: boolean) => Promise<void>
  read: () => Promise<void>
}
type SummaryState = {
  summary: Ref<SecuritySummary>
  refresh: () => Promise<void>
}
function mount<T>(
  component: typeof AccountDevicesPanel | typeof SecurityEventsPanel | typeof AccountSecurityNotice,
) {
  let state!: T
  const app = renderer.createApp({
    setup() {
      state = component.setup!({ preview: undefined }, { expose: () => {} } as never) as unknown as T
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return state
}
const current: LoginDevice = {
  id: 'current',
  name: 'Windows · Chrome',
  addressHint: '203.0.*.*',
  current: true,
  signedInAt: '2026-11-26T01:00:00Z',
  lastActiveAt: '2026-11-26T02:00:00Z',
  expiresAt: '2026-11-26T14:00:00Z',
}
const other: LoginDevice = { ...current, id: 'other', name: 'iPhone · Safari', current: false }
function event(id: number): SecurityEvent {
  return {
    id,
    kind: 'NEW_DEVICE_LOGIN',
    title: '新设备登录',
    body: '请确认',
    deviceName: current.name,
    addressHint: current.addressHint,
    alert: true,
    read: false,
    createdAt: current.signedInAt,
  }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  vi.stubGlobal('window', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: mocks.dispatch,
  })
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })
  mocks.auth.user = { id: 1 }
  mocks.auth.contentHidden = false
  mocks.list.mockResolvedValue([current, other])
  mocks.events.mockResolvedValue({ items: [event(20), event(19)], nextCursor: 19 })
  mocks.summary.mockResolvedValue({ unreadCount: 1, alerts: [event(20)], latestId: 20 })
  mocks.ask.mockResolvedValue(true)
  mocks.replace.mockResolvedValue(undefined)
  mocks.logoutOthers.mockResolvedValue({ revokedCount: 1 })
  mocks.revoke.mockResolvedValue({ current: false })
  mocks.read.mockResolvedValue({ unreadCount: 1, latestId: 21, alerts: [event(21)] })
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('登录设备与账号安全', () => {
  it('一键退出保留当前设备，取消不写入', async () => {
    const state = mount<DeviceState>(AccountDevicesPanel)
    await nextTick()
    mocks.ask.mockResolvedValueOnce(false)
    await state.logoutOthers()
    expect(mocks.logoutOthers).not.toHaveBeenCalled()
    await state.logoutOthers()
    expect(state.devices.value).toEqual([current])
    expect(mocks.auth.user).toEqual({ id: 1 })
    expect(mocks.replace).not.toHaveBeenCalled()
    expect(state.message.value).toContain('当前设备保持登录')
  })
  it('单独退出其他设备后保留当前页面；失败保留可重试的设备列表', async () => {
    const state = mount<DeviceState>(AccountDevicesPanel)
    await nextTick()
    mocks.revoke.mockRejectedValueOnce(new Error('暂时断网'))
    await state.revoke(other)
    expect(state.devices.value).toHaveLength(2)
    expect(state.error.value).toBe('暂时断网')
    await state.revoke(other)
    expect(mocks.revoke).toHaveBeenLastCalledWith('other')
    expect(state.devices.value).toEqual([current])
    expect(mocks.reset).not.toHaveBeenCalled()
  })
  it('退出当前设备先隐藏私密内容，即使导航失败也不还原', async () => {
    const state = mount<DeviceState>(AccountDevicesPanel)
    await nextTick()
    mocks.revoke.mockResolvedValueOnce({ current: true })
    mocks.replace.mockRejectedValueOnce(new Error('导航失败'))
    await state.revoke(current)
    expect(mocks.auth.user).toBeNull()
    expect(mocks.auth.contentHidden).toBe(true)
    expect(mocks.reset).toHaveBeenCalledOnce()
    expect(state.error.value).toBe('')
  })
  it('退出请求不重复提交；卸载后的读取不写回', async () => {
    const state = mount<DeviceState>(AccountDevicesPanel)
    await nextTick()
    const pending = deferred<{ revokedCount: number }>()
    mocks.logoutOthers.mockReturnValueOnce(pending.promise)
    const first = state.logoutOthers()
    await nextTick()
    await state.logoutOthers()
    expect(mocks.logoutOthers).toHaveBeenCalledOnce()
    pending.resolve({ revokedCount: 1 })
    await first
    const loading = deferred<LoginDevice[]>()
    mocks.list.mockReturnValueOnce(loading.promise)
    const read = state.load()
    unmounts.pop()!()
    loading.resolve([other])
    await read
    expect(state.devices.value).toEqual([current])
  })
  it('安全记录分页去重，已读以已加载记录为截止点', async () => {
    const state = mount<EventState>(SecurityEventsPanel)
    await nextTick()
    mocks.events.mockResolvedValueOnce({ items: [event(19), event(18)] })
    await state.load(true)
    expect(mocks.events).toHaveBeenLastCalledWith(19)
    expect(state.items.value.map((item) => item.id)).toEqual([20, 19, 18])
    await state.read()
    expect(mocks.read).toHaveBeenCalledWith(20)
    expect(state.items.value.every((item) => item.read)).toBe(true)
    expect(mocks.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'between:security-read' }),
    )
  })
  it('分页失败保留原记录和游标，允许重试', async () => {
    const state = mount<EventState>(SecurityEventsPanel)
    await nextTick()
    mocks.events.mockRejectedValueOnce(new Error('网络较慢'))
    await state.load(true)
    expect(state.items.value).toHaveLength(2)
    expect(state.cursor.value).toBe(19)
    expect(state.error.value).toBe('网络较慢')
  })
  it('顶部提醒按时刷新；网络失败保留提醒，卸载清理定时器', async () => {
    vi.useFakeTimers()
    const state = mount<{ summary: Ref<SecuritySummary> }>(AccountSecurityNotice)
    await nextTick()
    expect(state.summary.value.unreadCount).toBe(1)
    mocks.summary.mockRejectedValueOnce(new Error('断网'))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(state.summary.value.unreadCount).toBe(1)
    unmounts.pop()!()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('摘要读取途中标为已读时丢弃旧响应，并补读最新状态', async () => {
    const pending = deferred<SecuritySummary>()
    mocks.summary.mockReturnValueOnce(pending.promise)
    const state = mount<SummaryState>(AccountSecurityNotice)
    await nextTick()
    mocks.summary.mockResolvedValueOnce({ unreadCount: 0, alerts: [] })
    await state.refresh()
    pending.resolve({ unreadCount: 4, alerts: [event(20)] })
    await nextTick()
    await nextTick()
    expect(mocks.summary).toHaveBeenCalledTimes(2)
    expect(state.summary.value.unreadCount).toBe(0)
  })
  it('安全记录加载途中发生变更时补刷新，不丢失新操作', async () => {
    const pending = deferred<{ items: SecurityEvent[]; nextCursor?: number }>()
    mocks.events.mockReturnValueOnce(pending.promise)
    const state = mount<EventState>(SecurityEventsPanel)
    const refresh = vi
      .mocked(window.addEventListener)
      .mock.calls.find(([name]) => name === 'between:security-updated')?.[1] as EventListener
    expect(refresh).toBeTypeOf('function')
    refresh(new Event('between:security-updated'))
    mocks.events.mockResolvedValueOnce({ items: [event(21), event(20)] })
    pending.resolve({ items: [event(20)] })
    await nextTick()
    await nextTick()
    expect(mocks.events).toHaveBeenCalledTimes(2)
    expect(state.items.value[0]?.id).toBe(21)
  })
  it('已读请求处理中发生安全操作时，完成后仍刷新最新记录', async () => {
    const state = mount<EventState>(SecurityEventsPanel)
    await nextTick()
    const pending = deferred<SecuritySummary>()
    mocks.read.mockReturnValueOnce(pending.promise)
    const reading = state.read()
    const refresh = vi
      .mocked(window.addEventListener)
      .mock.calls.find(([name]) => name === 'between:security-updated')?.[1] as EventListener
    mocks.events.mockResolvedValueOnce({ items: [event(21), { ...event(20), read: true }] })
    refresh(new Event('between:security-updated'))
    pending.resolve({ unreadCount: 1, latestId: 21, alerts: [event(21)] })
    await reading
    await nextTick()
    expect(state.items.value[0]).toMatchObject({ id: 21, read: false })
    expect(mocks.events).toHaveBeenCalledTimes(2)
  })
})
