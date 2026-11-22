import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ssrContextKey, type Ref } from 'vue'
import RecoverView from './RecoverView.vue'
import SecurityView from './SecurityView.vue'
import LoginView from './LoginView.vue'

const mocks = vi.hoisted(() => ({
  recover: vi.fn(),
  security: vi.fn(),
  recoveryCodes: vi.fn(),
  changePassword: vi.fn(),
  logoutAll: vi.fn(),
  refreshCsrf: vi.fn(),
  replace: vi.fn(),
  reset: vi.fn(),
  message: vi.fn(),
  login: vi.fn(),
  initialize: vi.fn(),
  query: {} as Record<string, unknown>,
  auth: { user: {} as object | null, initialized: true, config: {} },
}))
vi.mock('../components/AuthLayout.vue', () => ({ default: {} }))
vi.mock('../components/BaseModal.vue', () => ({ default: {} }))
vi.mock('../stores/auth', () => ({
  useAuthStore: () => ({ ...mocks.auth, login: mocks.login, initialize: mocks.initialize }),
}))
vi.mock('../stores/space', () => ({
  useSpaceStore: () => ({ reset: mocks.reset, message: mocks.message }),
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.query }),
  useRouter: () => ({ replace: mocks.replace }),
}))
vi.mock('../lib/api', () => ({
  api: mocks,
  refreshCsrf: mocks.refreshCsrf,
  errorMessage: (e: unknown) => (e instanceof Error ? e.message : String(e)),
}))

type State = {
  downloadStarted: Ref<boolean>
  download: () => void
  username: Ref<string>
  code: Ref<string>
  password: Ref<string>
  confirmation: Ref<string>
  current: Ref<string>
  codePassword: Ref<string>
  logoutPassword: Ref<string>
  codes: Ref<string[]>
  modal: Ref<boolean>
  busy: Ref<boolean>
  loading: Ref<boolean>
  error: Ref<string>
  loadError: Ref<string>
  recover: () => Promise<void>
  change: () => Promise<void>
  generate: () => Promise<void>
  logoutAll: () => Promise<void>
  load: () => Promise<void>
  login: () => Promise<void>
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
function setup(component: typeof RecoverView | typeof SecurityView | typeof LoginView) {
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = component.setup!({}, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return state
}
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.query = { username: '  my_account  ', redirect: '/circles/7' }
  mocks.security.mockResolvedValue({ username: 'my_account', recoveryCodesRemaining: 0 })
  mocks.recoveryCodes.mockResolvedValue(['A'.repeat(32)])
  mocks.refreshCsrf.mockReset().mockResolvedValue(undefined)
  mocks.replace.mockResolvedValue(undefined)
  vi.stubGlobal('window', { confirm: vi.fn().mockReturnValue(true) })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('账号恢复与安全交互回归', () => {
  it('恢复校验、双提交、站内跳转；后置 CSRF 失败不能误报重设失败', async () => {
    const state = setup(RecoverView)
    expect(state.username.value).toBe('my_account')
    state.password.value = state.confirmation.value = 'new-password'
    state.code.value = 'invalid'
    await state.recover()
    expect(mocks.recover).not.toHaveBeenCalled()
    state.code.value = ' abcd0123-4567abcd-01234567-89abcdef '
    const pending = deferred()
    mocks.recover.mockReturnValueOnce(pending.promise)
    mocks.refreshCsrf.mockRejectedValueOnce(new Error('CSRF 获取失败'))
    const recovering = state.recover()
    await state.recover()
    expect(mocks.recover).toHaveBeenCalledOnce()
    expect(mocks.recover).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'my_account',
        recoveryCode: 'ABCD01234567ABCD0123456789ABCDEF',
      }),
    )
    pending.resolve()
    await recovering
    expect(state.error.value).toBe('')
    expect(state.code.value).toBe('')
    expect(state.password.value).toBe('')
    expect(mocks.refreshCsrf).not.toHaveBeenCalled()
    expect(mocks.replace).toHaveBeenCalledWith({
      path: '/login',
      query: { username: 'my_account', redirect: '/circles/7', changed: '1' },
    })
  })
  it('恢复成功后跳转失败不会再消费恢复码', async () => {
    const state = setup(RecoverView)
    state.password.value = state.confirmation.value = 'new-password'
    state.code.value = 'ABCD01234567ABCD0123456789ABCDEF'
    mocks.replace.mockRejectedValueOnce(new Error('页面资源失败'))
    await state.recover()
    expect(state.error.value).toContain('密码已重设成功')
    await state.recover()
    expect(mocks.recover).toHaveBeenCalledOnce()
  })
  it.each(['change', 'logoutAll'] as const)('%s 成功后导航失败不重复写入', async (action) => {
    const state = setup(SecurityView)
    await nextTick()
    state.current.value = state.logoutPassword.value = 'password'
    state.password.value = state.confirmation.value = 'new-password'
    mocks.replace.mockRejectedValueOnce(new Error('页面资源失败'))
    await state[action]()
    expect(state.error.value).toContain(action === 'change' ? '密码已更新成功' : '所有设备已退出')
    await state[action]()
    expect(action === 'change' ? mocks.changePassword : mocks.logoutAll).toHaveBeenCalledOnce()
  })
  it('安全信息加载失败可重试，不用未知状态提交', async () => {
    mocks.security.mockRejectedValueOnce(new Error('断网'))
    const state = setup(SecurityView)
    await nextTick()
    expect(state.loadError.value).toBe('断网')
    state.codePassword.value = 'password'
    await state.generate()
    expect(mocks.recoveryCodes).not.toHaveBeenCalled()
    await state.load()
    expect(state.loadError.value).toBe('')
    expect(state.loading.value).toBe(false)
  })
  it('恢复码生成先确认、防重复；生成后的读取失败不丢失新码', async () => {
    const state = setup(SecurityView)
    await nextTick()
    state.codePassword.value = 'password'
    vi.mocked(window.confirm).mockReturnValueOnce(false)
    await state.generate()
    expect(mocks.recoveryCodes).not.toHaveBeenCalled()
    const pending = deferred()
    mocks.recoveryCodes.mockReturnValueOnce(pending.promise.then(() => ['A'.repeat(32)]))
    mocks.security.mockRejectedValueOnce(new Error('刷新失败'))
    const generating = state.generate()
    await state.generate()
    expect(mocks.recoveryCodes).toHaveBeenCalledOnce()
    pending.resolve()
    await generating
    expect(state.codes.value).toEqual(['A'.repeat(32)])
    expect(state.modal.value).toBe(true)
    expect(state.error.value).toBe('')
    expect(state.loadError.value).toBe('刷新失败')
  })
  it.each(['change', 'logoutAll'] as const)(
    '%s 成功不依赖后置 CSRF，提示区分改密和退出',
    async (action) => {
      const state = setup(SecurityView)
      await nextTick()
      state.current.value = state.logoutPassword.value = 'password'
      state.password.value = state.confirmation.value = 'new-password'
      const pending = deferred()
      const apiCall = action === 'change' ? mocks.changePassword : mocks.logoutAll
      apiCall.mockReturnValueOnce(pending.promise)
      mocks.refreshCsrf.mockRejectedValueOnce(new Error('CSRF 获取失败'))
      const submitting = state[action]()
      await state[action]()
      expect(apiCall).toHaveBeenCalledOnce()
      pending.resolve()
      await submitting
      expect(state.error.value).toBe('')
      expect(mocks.refreshCsrf).not.toHaveBeenCalled()
      expect(mocks.replace).toHaveBeenCalledWith({
        path: '/login',
        query: action === 'change' ? { changed: '1' } : { signedOut: '1' },
      })
    },
  )
  it('下载只报告已发起，不承诺保存成功；失败保留恢复码', async () => {
    vi.useFakeTimers()
    try {
      const state = setup(SecurityView)
      await nextTick()
      state.codes.value = ['A'.repeat(32)]
      const click = vi.fn()
      vi.stubGlobal('document', { createElement: () => ({ click }) })
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:recovery')
      const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
      state.download()
      expect(state.downloadStarted.value).toBe(true)
      expect(revoke).not.toHaveBeenCalled()
      vi.runAllTimers()
      expect(revoke).toHaveBeenCalledWith('blob:recovery')
      click.mockImplementationOnce(() => {
        throw new Error('下载受限')
      })
      state.download()
      expect(state.downloadStarted.value).toBe(false)
      expect(state.codes.value).toEqual(['A'.repeat(32)])
      expect(mocks.message).toHaveBeenCalledWith('无法发起下载，请复制恢复码并离线保存。', true)
      vi.runAllTimers()
    } finally {
      vi.useRealTimers()
    }
  })
  it('登录预填账号受限，登录前重新获取 CSRF；失败允许重试', async () => {
    mocks.query.username = 'a'.repeat(40)
    const state = setup(LoginView)
    expect(state.username.value).toHaveLength(32)
    state.password.value = 'password'
    mocks.refreshCsrf.mockRejectedValueOnce(new Error('CSRF 获取失败'))
    await state.login()
    expect(mocks.login).not.toHaveBeenCalled()
    expect(state.busy.value).toBe(false)
    await state.login()
    expect(mocks.login).toHaveBeenCalledWith('a'.repeat(32), 'password')
    expect(mocks.replace).toHaveBeenCalledWith('/circles/7')
  })
})
