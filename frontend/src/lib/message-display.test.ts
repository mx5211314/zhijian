import { describe, expect, it } from 'vitest'
import { messageDayKey, messageDayLabel, messageTime } from './message-display'

describe('私信的日期与时间', () => {
  const now = new Date(2026, 11, 16, 15, 30)
  it('今天和昨天按本地日历日分组，包括跨月', () => {
    const today = new Date(2026, 11, 16, 8).toISOString()
    expect(messageDayLabel(today, now)).toBe('今天')
    expect(messageDayLabel(new Date(2026, 11, 15, 23).toISOString(), now)).toBe('昨天')
    expect(
      messageDayLabel(new Date(2026, 10, 30, 23).toISOString(), new Date(2026, 11, 1, 8)),
    ).toBe('昨天')
    expect(messageDayKey(today)).toBe(messageDayKey(new Date(2026, 11, 16, 22).toISOString()))
  })
  it('旧消息有日期，不同年份补年份；气泡只显示时分', () => {
    expect(messageDayLabel(new Date(2026, 11, 1, 12).toISOString(), now)).toBe('12月1日')
    expect(messageDayLabel(new Date(2025, 11, 1, 12).toISOString(), now)).toBe('2025年12月1日')
    expect(messageTime(new Date(2026, 11, 16, 15, 9).toISOString())).toBe('15:09')
  })
  it('坏时间不抛错，不给用户显示 Invalid Date', () => {
    expect(messageDayLabel('invalid', now)).toBe('')
    expect(messageTime('invalid')).toBe('')
  })
})
