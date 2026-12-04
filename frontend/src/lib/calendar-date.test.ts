import { describe, expect, it } from 'vitest'
import { calendarDate, calendarToday, calendarWeeks, monthDate, shiftDate } from './calendar-date'

describe('日历日期按字符串计算', () => {
  it('拒绝无效日期并保留闰年日期', () => {
    expect(calendarDate('2026-02-29')).toBeUndefined()
    expect(calendarDate('2024-02-29')?.getUTCDate()).toBe(29)
    expect(calendarDate('2026-13-01')).toBeUndefined()
  })
  it('跨月和跨年按真实日历移动，月末定位不溢出', () => {
    expect(shiftDate('2026-01-01', -1)).toBe('2025-12-31')
    expect(shiftDate('2024-02-28', 1)).toBe('2024-02-29')
    expect(monthDate(2026, 1, 31)).toBe('2026-02-28')
    expect(monthDate(2024, 1, 31)).toBe('2024-02-29')
  })
  it('每行从周一开始，跨年仍有完整的六周', () => {
    const weeks = calendarWeeks('2027-01-01')
    expect(weeks).toHaveLength(6)
    expect(weeks.every((week) => week.length === 7)).toBe(true)
    expect(weeks[0]).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
  })
  it('使用北京时间识别真实当天', () => {
    expect(calendarToday(new Date('2026-11-25T16:00:00Z'))).toBe('2026-11-26')
    expect(calendarToday(new Date('2026-11-26T15:59:00Z'))).toBe('2026-11-26')
    expect(calendarToday(new Date('2026-11-26T16:00:00Z'))).toBe('2026-11-27')
  })
})
