import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { http } from './api'
import { accountRestricted } from './account-access'

beforeEach(() => {
  accountRestricted.value = false
  vi.stubGlobal('window', { dispatchEvent: vi.fn() })
  vi.stubGlobal('location', { pathname: '/circles' })
})
afterEach(() => vi.unstubAllGlobals())

describe('服务端账号受限处理', () => {
  it('多个并行请求被拒绝时只通知一次，避免反复打断恢复导航', async () => {
    const response = { status: 423, statusText: '', data: { code: 'ACCOUNT_PAUSED' }, headers: {}, config: { headers: new AxiosHeaders() } }
    const error = new AxiosError('denied', undefined, undefined, undefined, response)
    await Promise.allSettled([1, 2, 3].map(() => http.get('/posts', { adapter: () => Promise.reject(error) })))
    expect(accountRestricted.value).toBe(true)
    expect(window.dispatchEvent).toHaveBeenCalledOnce()
  })
  it.each([
    [423, 'ACCOUNT_PAUSED', true],
    [423, 'RECORD_LOCKED', false],
    [403, 'CIRCLE_ACCESS_DENIED', false],
    [404, 'NOT_FOUND', false],
  ])('只处理账号级拒绝 %i %s', async (status, code, restricted) => {
    const response = { status, statusText: '', data: { code }, headers: {}, config: { headers: new AxiosHeaders() } }
    const error = new AxiosError('denied', undefined, undefined, undefined, response)
    await expect(http.get('/posts', { adapter: () => Promise.reject(error) })).rejects.toBe(error)
    expect(accountRestricted.value).toBe(restricted)
    if (restricted) expect(window.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'between:account-restricted' }))
    else expect(window.dispatchEvent).not.toHaveBeenCalled()
  })
})
