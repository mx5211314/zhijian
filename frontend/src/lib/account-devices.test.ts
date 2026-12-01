import { afterEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { accountDevices, securityDate } from './account-devices'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn(), put: vi.fn() }))
vi.mock('./api', () => ({ http: mocks }))
afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
describe('账号安全接口', () => {
  it('使用一致的北京时间展示 UTC 操作时间', () => {
    expect(securityDate('2026-11-25T23:05:00Z')).toContain('2026/11/26')
    expect(securityDate('2026-11-25T23:05:00Z')).toContain('07:05')
    expect(securityDate('invalid')).toBe('时间暂不可用')
  })
  it('设备被撤销时触发全局隐私屏', async () => {
    const dispatch = vi.fn()
    vi.stubGlobal('window', { dispatchEvent: dispatch })
    const config = { headers: new AxiosHeaders() }
    mocks.get.mockRejectedValueOnce(
      new AxiosError('登录已失效', 'ERR_BAD_REQUEST', config, undefined, {
        data: { code: 'SESSION_REVOKED' },
        status: 401,
        statusText: '',
        headers: {},
        config,
      }),
    )
    await expect(accountDevices.summary()).rejects.toThrow('登录已失效')
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'between:session-expired' }),
    )
  })
})
