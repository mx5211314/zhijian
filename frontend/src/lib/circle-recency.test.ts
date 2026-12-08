import { describe, expect, it } from 'vitest'
import { circleRecency } from './circle-recency'

describe('圈子内容更新时间', () => {
  const now = Date.parse('2026-12-07T01:00:00Z')
  it('服务端无时区时间按 UTC 读取，跨北京时间零点显示昨天', () => {
    expect(circleRecency({ postCount: 1, lastContentAt: '2026-12-06T18:00:00' }, now)).toEqual({
      label: '今天有更新',
      datetime: '2026-12-06T18:00:00.000Z',
    })
    expect(circleRecency({ postCount: 1, lastContentAt: '2026-12-06T15:59:59Z' }, now).label).toBe(
      '昨天有更新',
    )
    expect(
      circleRecency({ postCount: 1, lastContentAt: '2026-12-07T02:00:00+08:00' }, now).label,
    ).toBe('今天有更新')
  })
  it('较早日期展示月日，跨年展示年份', () => {
    expect(circleRecency({ postCount: 1, lastContentAt: '2026-12-04T18:00:00' }, now).label).toBe(
      '12月5日更新',
    )
    expect(circleRecency({ postCount: 1, lastContentAt: '2025-12-04T18:00:00' }, now).label).toBe(
      '2025年12月5日更新',
    )
  })
  it('缺失或损坏的时间不会虚构刚刚更新，空圈子有明确提示', () => {
    expect(circleRecency({ postCount: 0 }, now)).toEqual({
      label: '还没有记录',
      datetime: undefined,
    })
    expect(circleRecency({ postCount: 3, lastContentAt: 'invalid' }, now)).toEqual({
      label: '进入圈子回看',
      datetime: undefined,
    })
  })
})
