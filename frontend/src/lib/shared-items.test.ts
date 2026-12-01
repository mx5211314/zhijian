import { describe, expect, it } from 'vitest'
import { itemDateProblem, itemToday, sharedItemPhotoProblem, itemStatus, loanStatus } from './shared-items'

describe('借还日期与照片校验', () => {
  it('日期固定按北京时间，跨 UTC 日界不偏移', () => {
    expect(itemToday(new Date('2026-11-26T16:01:00Z'))).toBe('2026-11-27')
    expect(itemToday(new Date('2026-11-26T15:59:00Z'))).toBe('2026-11-26')
  })
  it('阻止缺失、过去和倒置的借还日期，允许当天借还', () => {
    expect(itemDateProblem('', '', '2026-11-26')).toContain('请选择')
    expect(itemDateProblem('2026-11-25', '2026-11-27', '2026-11-26')).toContain('早于今天')
    expect(itemDateProblem('2026-11-27', '2026-11-26', '2026-11-26')).toContain('早于借用')
    expect(itemDateProblem('2026-11-26', '2026-11-26', '2026-11-26')).toBe('')
  })
  it('限制图片格式、数量和整个请求的总大小', () => {
    const png = { name: '照片.png', type: 'image/png', size: 20 }
    expect(sharedItemPhotoProblem([])).toBe('')
    expect(sharedItemPhotoProblem([png])).toBe('')
    expect(sharedItemPhotoProblem([png, png, png, png])).toContain('三张')
    expect(sharedItemPhotoProblem([{ ...png, name: '恶意.svg', type: 'image/svg+xml' }])).toContain('JPG')
    expect(sharedItemPhotoProblem([{ ...png, name: 'notpng' }])).toContain('JPG')
    expect(sharedItemPhotoProblem([{ ...png, size: 0 }])).toContain('非空')
    expect(sharedItemPhotoProblem([{ ...png, size: 5 * 1024 * 1024 }, { ...png, size: 5 * 1024 * 1024 }])).toContain('合计')
  })
  it('区分物品保留与实际借出状态', () => {
    expect(itemStatus.RESERVED).toBe('待借出交接')
    expect(loanStatus.APPROVED).toContain('待交接')
    expect(loanStatus.RETURNED).toBe('已归还')
  })
})
