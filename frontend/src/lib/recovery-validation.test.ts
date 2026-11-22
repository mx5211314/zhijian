import { describe, expect, it } from 'vitest'
import { normalizeRecoveryCode, recoveryCodeError, recoveryQuery } from './recovery-validation'

describe('恢复码输入与跳转', () => {
  it('规范化分组、大小写和粘贴空白，输出与后端一致的原文', () => {
    const input = ' abcd0123-4567abcd\t-01234567-89abcdef\n '
    expect(normalizeRecoveryCode(input)).toBe('ABCD01234567ABCD0123456789ABCDEF')
    expect(recoveryCodeError(input)).toBe('')
  })
  it.each([
    '',
    'A'.repeat(31),
    'A'.repeat(33),
    'G'.repeat(32),
    'Ａ'.repeat(32),
    `${'A'.repeat(32)}\n${'B'.repeat(32)}`,
  ])('拒绝无效恢复码 %s', (input) => {
    expect(recoveryCodeError(input)).not.toBe('')
  })
  it('仅传递长度受限的自有账号和站内跳转，拒绝数组与站外地址', () => {
    expect(recoveryQuery('  my_account  ', '/circles/7?tab=posts')).toEqual({
      username: 'my_account',
      redirect: '/circles/7?tab=posts',
    })
    expect(recoveryQuery('a'.repeat(40), '//example.com')).toEqual({
      username: 'a'.repeat(32),
      redirect: '/',
    })
    expect(recoveryQuery(['account'], ['//example.com'])).toEqual({})
    expect(recoveryQuery(' ', '/recover')).toEqual({ redirect: '/' })
  })
})
