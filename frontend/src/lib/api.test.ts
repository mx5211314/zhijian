import { describe, expect, it } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { errorMessage } from './api'

function responseError(status: number, data: unknown) {
  return new AxiosError('Request failed', undefined, undefined, undefined, {
    status,
    data,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
  })
}

describe('面向用户的网络错误提示', () => {
  it('网关返回非 JSON 的上传超限也能说明原因', () => {
    expect(errorMessage(responseError(413, '<html>Too large</html>'))).toContain('照片超过上传限制')
  })
  it('超时不误导用户检查后端启动状态', () => {
    expect(errorMessage(new AxiosError('timeout', 'ECONNABORTED'))).toContain('操作超时')
  })
  it('断网给出可操作的提示', () => {
    expect(errorMessage(new AxiosError('Network Error', 'ERR_NETWORK'))).toContain('检查网络连接')
  })
  it('保留服务端明确的业务原因', () => {
    expect(errorMessage(responseError(429, { message: '正在处理其他照片，请稍后重试' }))).toBe(
      '正在处理其他照片，请稍后重试',
    )
  })
  it('服务端故障保留合法请求编号用于排查', () => {
    const requestId = '12345678-1234-1234-1234-123456789abc'
    expect(errorMessage(responseError(500, { message: '服务异常', requestId }))).toContain(
      requestId,
    )
    expect(errorMessage(responseError(500, { message: '服务异常', requestId: '<script>' }))).toBe(
      '服务异常',
    )
  })
})
