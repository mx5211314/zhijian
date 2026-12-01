import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  activityDateParts,
  activityInstant,
  activityRequestKey,
  activityTimeRange,
  beijingInput,
  responseLabel,
  validateActivityTime,
} from './activity-time'
import { randomUuid } from './crypto'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
describe('活动时间与 HTTP 创建请求', () => {
  it('日期输入显式使用北京时间偏移，不依赖操作系统时区', () => {
    expect(activityInstant('2026-11-25T18:30')).toBe('2026-11-25T18:30:00+08:00')
    expect(beijingInput('2026-11-25T10:30:00Z')).toBe('2026-11-25T18:30')
    expect(new Date(activityInstant('2026-11-25T18:30')!).toISOString()).toBe(
      '2026-11-25T10:30:00.000Z',
    )
  })
  it('跨 UTC 日期时仍显示北京时间发生日', () => {
    expect(beijingInput('2026-11-25T17:30:00Z')).toBe('2026-11-26T01:30')
    expect(activityDateParts('2026-11-25T17:30:00Z')).toEqual({
      month: '11月',
      day: '26',
      week: '周四',
    })
  })
  it('拒绝会被浏览器偷偷归一化的坏日期、秒和范围', () => {
    for (const value of [
      '2026-02-30T10:00',
      '2026-13-01T10:00',
      '2026-01-01T24:00',
      '2026-01-01T12:61',
      '2026-01-01T12:00:01',
      '1999-01-01T12:00',
      '2101-01-01T12:00',
      '',
    ])
      expect(activityInstant(value)).toBeUndefined()
    expect(activityInstant('2028-02-29T12:00')).toBeDefined()
  })
  it('结束应晚于开始且最多七天，允许补录过去的活动', () => {
    expect(validateActivityTime('2024-01-01T12:00', '2024-01-01T13:00')).toBe('')
    expect(validateActivityTime('2024-01-01T12:00', '2024-01-01T12:00')).toContain('晚于')
    expect(validateActivityTime('2024-01-01T12:00', '2023-12-31T12:00')).toContain('晚于')
    expect(validateActivityTime('2024-01-01T12:00', '2024-01-08T12:00')).toBe('')
    expect(validateActivityTime('2024-01-01T12:00', '2024-01-08T12:01')).toContain('7 天')
  })
  it('同日时间范围不重复日期，跨天显示完整结束日期', () => {
    const same = activityTimeRange('2026-11-25T10:00:00Z', '2026-11-25T12:00:00Z')
    expect(same).toContain('2026年11月25日')
    expect(same).toContain('18:00–20:00')
    expect(activityTimeRange('2026-11-25T15:00:00Z', '2026-11-25T18:00:00Z')).toContain(
      '2026-11-26 02:00',
    )
  })
  it('选中状态与未回复有明确文字', () => {
    expect(responseLabel()).toBe('还没回复')
    expect(responseLabel('GOING')).toBe('参加')
    expect(responseLabel('TENTATIVE')).toBe('待定')
    expect(responseLabel('DECLINED')).toBe('不参加')
  })
  it('安全上下文使用原生 UUID', () => {
    const spy = vi
      .spyOn(crypto, 'randomUUID')
      .mockReturnValue('00000000-0000-4000-8000-000000000001')
    expect(activityRequestKey()).toBe('00000000-0000-4000-8000-000000000001')
    expect(spy).toHaveBeenCalledOnce()
  })
  it('HTTP 无 randomUUID 时仍使用随机字节生成有效唯一 UUID', () => {
    const getRandomValues = crypto.getRandomValues.bind(crypto)
    vi.stubGlobal('crypto', { getRandomValues })
    const first = activityRequestKey(),
      second = activityRequestKey()
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(first).not.toBe(second)
  })
  it('统一 UUID 工具在 randomUUID 缺失时仍可生成值', () => {
    const getRandomValues = crypto.getRandomValues.bind(crypto)
    vi.stubGlobal('crypto', { getRandomValues })
    expect(randomUuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})
