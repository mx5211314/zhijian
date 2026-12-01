import { describe, expect, it } from 'vitest'
import { amountCents, centsAmount, equalShares, ledgerToday, netLabel } from './ledger'

describe('账本金额与分摊', () => {
  it('金额按整数分解析，不接受科学计数、负数和超过两位小数', () => {
    expect(amountCents('0.29')).toBe(29)
    expect(amountCents('999999.99')).toBe(99999999)
    expect(amountCents('0', true)).toBe(0)
    for (const amount of ['0', '-1', '1.001', '1e2', '1x22', '1,22', '01.00', ' 1', '1000000.00', 'NaN', '']) expect(amountCents(amount)).toBeUndefined()
  })
  it('平均分按账号顺序分配余数，小金额不丢分', () => {
    expect(equalShares(10000, [3, 1, 2])).toEqual([{ userId: 1, amount: '33.34' }, { userId: 2, amount: '33.33' }, { userId: 3, amount: '33.33' }])
    expect(equalShares(1, [3, 1, 2]).map(s => s.amount)).toEqual(['0.01', '0.00', '0.00'])
    expect(equalShares(100, [])).toEqual([])
  })
  it('所有均分方案合计始终等于原金额，金额格式保留两位小数', () => {
    for (const cents of [1, 2, 29, 100, 10000, 99999999]) for (const count of [1, 2, 3, 7, 50]) {
      const shares = equalShares(cents, Array.from({ length: count }, (_, i) => i + 1))
      expect(shares.reduce((sum, share) => sum + amountCents(share.amount, true)!, 0)).toBe(cents)
      const amounts = shares.map(s => amountCents(s.amount, true)!)
      expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1)
    }
    expect(centsAmount(-1)).toBe('-0.01'); expect(centsAmount(0)).toBe('0.00')
  })
  it('待付待收清楚区分，日期按北京时间取值', () => {
    expect(netLabel('0.00')).toBe('已平账'); expect(netLabel('-0.01')).toBe('待付 ¥0.01'); expect(netLabel('1.23')).toBe('待收 ¥1.23')
    expect(ledgerToday()).toMatch(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
  })
})
