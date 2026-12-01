import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'
import { useAuthStore } from './auth'
import type { User } from '../types'

const mocks = vi.hoisted(() => ({
  config: vi.fn(),
  me: vi.fn(),
  login: vi.fn(),
  csrf: vi.fn(),
  logout: vi.fn(),
}))
vi.mock('../lib/api', () => ({
  api: { config: mocks.config, me: mocks.me, login: mocks.login, logout: mocks.logout },
  refreshCsrf: mocks.csrf,
}))
function rejected(status: number) {
  return new AxiosError('failed', undefined, undefined, undefined, {
    status,
    data: {},
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
  })
}
describe('登录初始化和重试', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    mocks.config.mockResolvedValue({ demo: false })
    mocks.csrf.mockResolvedValue(undefined)
  })
  it('明确401可正常进入未登录状态', async () => {
    mocks.me.mockRejectedValue(rejected(401))
    const auth = useAuthStore()
    await auth.initialize(false)
    expect(auth.initialized).toBe(true)
    expect(auth.user).toBeNull()
  })
  it('服务异常不伪装成功初始化，下一次可恢复', async () => {
    mocks.me.mockRejectedValueOnce(rejected(503)).mockResolvedValueOnce({ id: 1 })
    const auth = useAuthStore()
    await expect(auth.initialize(false)).rejects.toBeInstanceOf(AxiosError)
    expect(auth.initialized).toBe(false)
    await auth.initialize(false)
    expect(auth.user?.id).toBe(1)
  })
  it('并发初始化只进行一组网络请求', async () => {
    mocks.me.mockRejectedValue(rejected(401))
    const auth = useAuthStore()
    await Promise.all([auth.initialize(false), auth.initialize(false)])
    expect(mocks.config).toHaveBeenCalledOnce()
    expect(mocks.me).toHaveBeenCalledOnce()
  })
  it('主动退出标记覆盖整个请求，并发点击共用一次退出', async () => {
    const auth = useAuthStore()
    auth.user = { id: 1, displayName: '测试账号' } as User
    let resolve!: () => void
    mocks.logout.mockReturnValueOnce(
      new Promise<void>((done) => {
        resolve = done
      }),
    )
    const first = auth.logout()
    const second = auth.logout()
    expect(auth.loggingOut).toBe(true)
    expect(auth.contentHidden).toBe(true)
    expect(mocks.logout).toHaveBeenCalledOnce()
    expect(auth.user).not.toBeNull()
    resolve()
    await Promise.all([first, second])
    expect(auth.loggingOut).toBe(false)
    expect(auth.contentHidden).toBe(true)
    expect(auth.user).toBeNull()
  })
  it('退出请求失败保留用户并恢复可重试状态', async () => {
    const auth = useAuthStore()
    auth.user = { id: 1, displayName: '测试账号' } as User
    mocks.logout.mockRejectedValueOnce(new Error('网络失败')).mockResolvedValueOnce(undefined)
    await expect(auth.logout()).rejects.toThrow('网络失败')
    expect(auth.user?.id).toBe(1)
    expect(auth.loggingOut).toBe(false)
    expect(auth.contentHidden).toBe(true)
    await auth.logout()
    expect(auth.user).toBeNull()
  })
  it('退出隐藏之后，只有再次登录成功才解除隐藏', async () => {
    const auth = useAuthStore()
    auth.user = { id: 1 } as User
    mocks.logout.mockResolvedValue(undefined)
    await auth.logout()
    mocks.login.mockRejectedValueOnce(new Error('密码错误'))
    await expect(auth.login('test', 'bad')).rejects.toThrow('密码错误')
    expect(auth.contentHidden).toBe(true)
    mocks.login.mockResolvedValueOnce({ id: 2 } as User)
    await auth.login('test', 'good')
    expect(auth.user?.id).toBe(2)
    expect(auth.contentHidden).toBe(false)
  })
})
