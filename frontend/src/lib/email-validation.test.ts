import { describe, expect, it } from 'vitest'
import { emailError, emailCodeError } from './email-validation'

describe('邮箱和验证码校验', () => {
  it.each(['name@example.com', 'a+tag@example.test', '  name@example.test  '])(
    '接受有效地址 %s',
    (email) => expect(emailError(email)).toBe(''),
  )
  it.each([
    '',
    'name',
    'a b@example.com',
    'name@',
    '<a>@example.test',
    'a'.repeat(255) + '@x.test',
  ])('拒绝无效地址', (email) => expect(emailError(email)).toBeTruthy())
  it('验证码仅接受六位数字，不截断或误认恢复码', () => {
    expect(emailCodeError(' 012345 ')).toBe('')
    expect(emailCodeError('12345')).toBeTruthy()
    expect(emailCodeError('abcd123')).toBeTruthy()
  })
})
