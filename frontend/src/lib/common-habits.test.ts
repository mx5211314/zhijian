import { describe, expect, it } from 'vitest'
import { habitEntryDate, habitDateText, type CommonHabit } from './common-habits'

const habit = (kind: CommonHabit['kind']): CommonHabit => ({
  id: 1, circleId: 2, kind, title: '旅程', prompt: '今天呢', visibility: 'CIRCLE',
  startDate: '2026-11-23', endDate: '2026-11-29', status: 'ACTIVE', revision: 0,
  canManage: true, canWrite: true, finishedAt: null,
})
describe('共同习惯的日期选择', () => {
  it('本周回答以周起点唯一识别，跨日进入仍编辑同一个回答', () => {
    expect(habitEntryDate(habit('WEEKLY'), '2026-11-23')).toBe('2026-11-23')
    expect(habitEntryDate(habit('WEEKLY'), '2026-11-29')).toBe('2026-11-23')
  })
  it('旅行默认今天，未开始和已结束按首尾日期翻阅', () => {
    expect(habitEntryDate(habit('TRAVEL'), '2026-11-22')).toBe('2026-11-23')
    expect(habitEntryDate(habit('TRAVEL'), '2026-11-27')).toBe('2026-11-27')
    expect(habitEntryDate(habit('TRAVEL'), '2026-11-30')).toBe('2026-11-29')
  })
  it('直接按服务器日期显示，不因浏览器时区跨日', () => {
    expect(habitDateText('2026-01-02')).toBe('1月2日')
    expect(habitDateText('2026-11-27')).toBe('11月27日')
  })
})
