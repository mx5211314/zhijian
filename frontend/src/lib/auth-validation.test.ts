import { describe, expect, it } from 'vitest'
import { inviteToken, loginRedirect, passwordError } from './auth-validation'
describe('账号表单校验', () => {
  it('密码确认和 UTF-8 字节上限与后端一致', () => {
    expect(passwordError('12345678', '12345678')).toBe('')
    expect(passwordError('12345678', '87654321')).toContain('不一致')
    expect(passwordError('密'.repeat(25), '密'.repeat(25))).toContain('72')
  })
  it('提取邀请链接里的令牌，拒绝普通网址', () => {
    const token = 'A'.repeat(32)
    expect(inviteToken(token)).toBe(token)
    expect(inviteToken('https://example.com/invite/' + token)).toBe(token)
    expect(inviteToken('https://example.com/')).toBeUndefined()
  })
  it('登录后仅跳转到站内业务页面', () => {
    expect(loginRedirect('/circles/1')).toBe('/circles/1')
    for (const value of ['https://evil.example', '//evil.example', '/login', '/recover', null])
      expect(loginRedirect(value)).toBe('/')
  })
})
