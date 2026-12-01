import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, reactive, ssrContextKey, type Ref } from 'vue'
import RegisterForm from './RegisterForm.vue'
const mocks = vi.hoisted(() => ({
  register: vi.fn(),
  replace: vi.fn(),
  message: vi.fn(),
  auth: { user: null as unknown },
}))
vi.mock('../lib/api', () => ({
  api: { register: mocks.register },
  errorMessage: (error: Error) => error.message,
}))
vi.mock('../stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ message: mocks.message }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: mocks.replace }) }))
type State = {
  name: Ref<string>
  username: Ref<string>
  password: Ref<string>
  confirmation: Ref<string>
  completed: Ref<boolean>
  error: Ref<string>
  joinMessage: Ref<string>
  submit: () => Promise<void>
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
function setup(token?: string) {
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = RegisterForm.setup!(reactive({ token }), {
        expose: () => {},
      } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  state.username.value = 'my_account'
  state.password.value = state.confirmation.value = 'Original2026!'
  return state
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.register.mockResolvedValue({ user: { id: 1 } })
  mocks.replace.mockResolvedValue(undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.restoreAllMocks()
})
describe('注册提交保护', () => {
  it('邀请注册必须填写说明并进入申请页，不能直接跳进私密圈子', async () => {
    const state = setup('valid-invitation-token-32chars!!')
    state.name.value = 'Xin'
    await state.submit()
    expect(mocks.register).not.toHaveBeenCalled()
    expect(state.error.value).toContain('说明你是谁')
    mocks.register.mockResolvedValueOnce({ user: { id: 2 }, joinRequestId: 7 })
    state.joinMessage.value = ' 我是 Xin '
    await state.submit()
    expect(mocks.register).toHaveBeenCalledWith(
      expect.objectContaining({ joinMessage: '我是 Xin' }),
    )
    expect(mocks.replace).toHaveBeenCalledWith('/join-requests?request=7')
    expect(mocks.message).toHaveBeenCalledWith(expect.stringContaining('等待朋友确认'))
  })
  it('纯空白昵称先拒绝，正常昵称去两端空格', async () => {
    const state = setup()
    state.name.value = '  '
    await state.submit()
    expect(mocks.register).not.toHaveBeenCalled()
    state.name.value = ' Xin '
    await state.submit()
    expect(mocks.register).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'Xin' }))
  })
  it('注册成功后导航失败不再次注册，并清空明文密码', async () => {
    const state = setup()
    state.name.value = 'Xin'
    mocks.replace.mockRejectedValueOnce(new Error('页面失败'))
    await state.submit()
    expect(state.completed.value).toBe(true)
    expect(state.error.value).toContain('账号已经创建成功')
    expect(state.password.value).toBe('')
    await state.submit()
    expect(mocks.register).toHaveBeenCalledOnce()
  })
})
