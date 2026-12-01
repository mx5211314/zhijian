import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ssrContextKey, type Ref } from 'vue'
import EmailRecoverView from './EmailRecoverView.vue'

const mocks = vi.hoisted(() => ({
  config: vi.fn(),
  request: vi.fn(),
  reset: vi.fn(),
  replace: vi.fn(),
  clearSpace: vi.fn(),
  auth: { user: null as unknown },
}))
vi.mock('../lib/api', () => ({
  api: {
    emailRecoveryConfig: mocks.config,
    requestEmailRecovery: mocks.request,
    resetPasswordByEmail: mocks.reset,
  },
  errorMessage: (error: Error) => error.message,
}))
vi.mock('../stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ reset: mocks.clearSpace }) }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: { username: '  my_account  ' } }),
  useRouter: () => ({ replace: mocks.replace }),
}))
vi.mock('../components/AuthLayout.vue', () => ({ default: {} }))
type State = {
  username: Ref<string>
  email: Ref<string>
  code: Ref<string>
  password: Ref<string>
  confirmation: Ref<string>
  error: Ref<string>
  challengeId: Ref<string>
  completed: Ref<boolean>
  remaining: Ref<number>
  enabled: Ref<boolean>
  busy: Ref<boolean>
  sendCode: () => Promise<void>
  reset: () => Promise<void>
}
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
function setup() {
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = EmailRecoverView.setup!({}, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return state
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  mocks.config.mockResolvedValue({ enabled: true })
  mocks.request.mockResolvedValue({
    challengeId: 'test-challenge',
    retryAfterSeconds: 60,
    expiresInSeconds: 600,
    message: '如果匹配会收到验证码',
  })
  mocks.reset.mockResolvedValue(undefined)
  mocks.replace.mockResolvedValue(undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.useRealTimers()
  vi.restoreAllMocks()
})
describe('邮箱验证码找回', () => {
  it('地址先校验，申请成功才开始倒计时，不能重复发信', async () => {
    const state = setup()
    await nextTick()
    expect(state.username.value).toBe('my_account')
    state.email.value = '错误地址'
    await state.sendCode()
    expect(mocks.request).not.toHaveBeenCalled()
    state.email.value = 'Name@Example.Test'
    await state.sendCode()
    expect(mocks.request).toHaveBeenCalledWith('my_account', 'name@example.test')
    expect(state.remaining.value).toBe(60)
    await state.sendCode()
    expect(mocks.request).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(60000)
    expect(state.remaining.value).toBe(0)
  })
  it('未申请或无效验证码不重设，成功后导航失败不再次写入', async () => {
    const state = setup()
    await nextTick()
    await state.reset()
    expect(mocks.reset).not.toHaveBeenCalled()
    state.email.value = 'name@example.test'
    await state.sendCode()
    state.code.value = '123'
    state.password.value = state.confirmation.value = 'Reset2026!'
    await state.reset()
    expect(mocks.reset).not.toHaveBeenCalled()
    state.code.value = '123456'
    mocks.replace.mockRejectedValueOnce(new Error('页面加载失败'))
    await state.reset()
    expect(state.completed.value).toBe(true)
    expect(state.error.value).toContain('已经重设成功')
    await state.reset()
    expect(mocks.reset).toHaveBeenCalledOnce()
    expect(state.password.value).toBe('')
  })
  it('服务关闭不能申请；请求失败不误显示验证码已发送', async () => {
    mocks.config.mockResolvedValueOnce({ enabled: false })
    const disabled = setup()
    await nextTick()
    disabled.email.value = 'name@example.test'
    await disabled.sendCode()
    expect(mocks.request).not.toHaveBeenCalled()
    const state = setup()
    await nextTick()
    state.email.value = 'name@example.test'
    mocks.request.mockRejectedValueOnce(new Error('发信不可用'))
    await state.sendCode()
    expect(state.remaining.value).toBe(0)
    expect(state.challengeId.value).toBe('')
    expect(state.error.value).toBe('发信不可用')
  })
})
