import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import {
  captureSupportError,
  clearSupportContext,
  rememberSupportNavigation,
  supportContext,
  supportPath,
} from './support-context'

function failure(
  url = '/posts',
  code = 'FORBIDDEN',
  requestId = 'b2dbf770-051e-4d70-9536-4066555ef208',
) {
  const config = { url, headers: new AxiosHeaders() }
  return new AxiosError('failed', 'ERR_BAD_RESPONSE', config, undefined, {
    status: 403,
    statusText: '',
    config,
    headers: {},
    data: { code, requestId },
  })
}
beforeEach(() => {
  clearSupportContext()
  vi.stubGlobal('navigator', { userAgent: 'Test Browser/1.0' })
  vi.stubGlobal('location', { pathname: '/circles/3' })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
describe('问题反馈自动诊断', () => {
  it('从原页面经帮助文档进入反馈仍保留来源', () => {
    rememberSupportNavigation('/help', '/circles/3?secret=value#photo')
    rememberSupportNavigation('/help/upload-failed', '/help')
    rememberSupportNavigation('/feedback', '/help/upload-failed')
    expect(supportContext()).toEqual({
      pagePath: '/circles/3',
      browserInfo: 'Test Browser/1.0',
      errorCode: '',
      requestId: '',
    })
  })
  it('只在相同页面附带最近错误，并忽略私密请求参数和正文', () => {
    captureSupportError(failure('/posts?private=value'))
    rememberSupportNavigation('/feedback', '/circles/3')
    expect(supportContext().errorCode).toBe('FORBIDDEN')
    expect(supportContext().requestId).toMatch(/^b2db/)
    rememberSupportNavigation('/profile', '/feedback')
    expect(supportContext().errorCode).toBe('')
  })
  it('拒绝外部路径并遮盖分享与邀请令牌', () => {
    expect(supportPath('//example.com')).toBe('')
    expect(supportPath('/share/private-token?password=123')).toBe('/share/[链接]')
    expect(supportPath('/invite/private-token')).toBe('/invite/[链接]')
    expect(supportPath('/path\\secret')).toBe('')
  })
  it('错误超过半小时不继续附带', () => {
    vi.useFakeTimers()
    captureSupportError(failure())
    vi.advanceTimersByTime(30 * 60 * 1000 + 1)
    expect(supportContext().requestId).toBe('')
  })
  it('账号、安全和反馈接口的错误不替换业务错误', () => {
    captureSupportError(failure())
    captureSupportError(failure('/auth/login', 'INVALID_CREDENTIALS'))
    captureSupportError(failure('/feedback', 'INVALID_INPUT'))
    expect(supportContext().errorCode).toBe('FORBIDDEN')
  })
  it('退出清除前一账号的诊断信息', () => {
    captureSupportError(failure())
    rememberSupportNavigation('/feedback', '/circles/3')
    clearSupportContext()
    expect(supportContext('/feedback').requestId).toBe('')
  })
})
