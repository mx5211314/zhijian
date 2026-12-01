import { describe, expect, it } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { describeError, errorMessage } from './error-feedback'

function failure(status?: number, data: unknown = undefined, code = 'ERR_BAD_RESPONSE') {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('Request failed', code, config, undefined, status
    ? { status, data, statusText: '', headers: {}, config } : undefined)
}

describe('统一错误描述', () => {
  it.each([
    [403, 'permission', '权限不足'], [404, 'not-found', '不存在'],
    [410, 'not-found', '不可访问'], [409, 'conflict', '冲突'],
    [412, 'conflict', '冲突'], [401, 'authentication', '登录'],
    [422, 'validation', '检查'], [429, 'rate-limit', '频繁'],
    [500, 'server', '服务'], [502, 'network', '连接'],
  ])('HTTP %s 分类明确且没有暴露 Axios 原始文案', (status, category, word) => {
    const detail = describeError(failure(status as number, '<html>failure</html>'))
    expect(detail.category).toBe(category)
    expect(detail.message).toContain(word)
    expect(detail.message).not.toContain('Request failed')
  })
  it('断网和超时归为网络错误，不承诺未知写入结果已保存', () => {
    expect(describeError(failure()).category).toBe('network')
    expect(errorMessage(failure(undefined, undefined, 'ETIMEDOUT'))).toContain('操作超时')
    expect(errorMessage(failure(502))).toContain('避免重复提交')
  })
  it('保留业务原因，补充权限和冲突类别', () => {
    expect(errorMessage(failure(403, { message: '仅圈主可修改' }))).toBe('权限不足：仅圈主可修改')
    expect(errorMessage(failure(409, { message: '记录版本已变化' }))).toBe('操作冲突：记录版本已变化')
  })
  it('同一错误的不同请求编号使用同一个去重键，但保留排障编号', () => {
    const a = describeError(failure(500, { message: '服务异常', requestId: '12345678-1234-1234-1234-123456789abc' }))
    const b = describeError(failure(500, { message: '服务异常', requestId: '87654321-1234-1234-1234-123456789abc' }))
    expect(a.key).toBe(b.key)
    expect(a.message).not.toBe(b.message)
  })
})
