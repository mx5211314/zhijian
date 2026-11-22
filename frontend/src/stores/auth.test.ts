import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'
import { useAuthStore } from './auth'

const mocks = vi.hoisted(() => ({ config: vi.fn(), me: vi.fn(), login: vi.fn(), csrf: vi.fn() }))
vi.mock('../lib/api', () => ({
  api: { config: mocks.config, me: mocks.me, login: mocks.login },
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
})
