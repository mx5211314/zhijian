import { afterEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders, CanceledError } from 'axios'
import { canRetryRead, waitForReadRetry } from './read-retry'
import { errorMessage } from './api'
function error(method: string, status?: number, code = 'ERR_NETWORK') {
  const config = { method, headers: new AxiosHeaders() }
  return new AxiosError(
    'Request failed with status code ' + status,
    code,
    config,
    undefined,
    status
      ? { status, data: '<html>Bad gateway</html>', statusText: '', headers: {}, config }
      : undefined,
  )
}
afterEach(() => vi.useRealTimers())
describe('短暂网关失败只重试读取', () => {
  it('GET / HEAD 临时网络和网关故障可重试，业务与认证拒绝不重试', () => {
    for (const status of [502, 503, 504]) expect(canRetryRead(error('get', status))).toBe(true)
    expect(canRetryRead(error('head', 502))).toBe(true)
    expect(canRetryRead(error('get'))).toBe(true)
    for (const status of [400, 401, 403, 404, 409, 429, 500])
      expect(canRetryRead(error('get', status))).toBe(false)
  })
  it('POST / PUT / PATCH / DELETE 永不自动重放', () => {
    for (const method of ['post', 'put', 'patch', 'delete'])
      expect(canRetryRead(error(method, 502))).toBe(false)
    expect(canRetryRead(new CanceledError())).toBe(false)
  })
  it('延迟中取消立即停止，不再发读取', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const waiting = waitForReadRetry(1000, controller.signal)
    const result = expect(waiting).rejects.toBeInstanceOf(CanceledError)
    controller.abort()
    await result
    expect(vi.getTimerCount()).toBe(0)
  })
  it('非 JSON 网关错误与英文异常不直接展示 Axios 文案', () => {
    expect(errorMessage(error('get', 502))).toContain('连接暂时不稳定')
    expect(errorMessage(new Error('Request failed with status code 502'))).not.toContain(
      'Request failed',
    )
  })
})
