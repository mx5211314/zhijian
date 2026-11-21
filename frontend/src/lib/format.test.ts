import { afterEach, describe, expect, it, vi } from 'vitest'
import { coverUrl, fullDate, relativeDate, safeExternalUrl } from './format'
describe('安全链接与展示格式', () => {
  afterEach(() => vi.useRealTimers())
  it('只允许 HTTP 和 HTTPS，不允许脚本、数据链接或带凭据的链接', () => {
    expect(safeExternalUrl('https://example.com/video')).toBe('https://example.com/video')
    for (const url of [
      'javascript:alert(1)',
      'data:text/html,hello',
      '//example.com',
      'https://user:password@example.com',
      'not a link',
    ])
      expect(safeExternalUrl(url)).toBeUndefined()
  })
  it('封面只来自预设的安全资源', () => {
    expect(coverUrl('forest')).toBe('/images/forest.jpg')
    expect(coverUrl('../../secret')).toBe('/images/mountain.jpg')
  })
  it('使用实际发布时间展示相对日期', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-05T10:00:00Z'))
    expect(relativeDate('2026-11-05T09:59:45Z')).toBe('刚刚')
    expect(relativeDate('2026-11-05T09:30:00Z')).toBe('30 分钟前')
    expect(relativeDate('2026-11-05T08:00:00Z')).toBe('2 小时前')
    expect(relativeDate('invalid')).toBe('')
  })
  it('可选日期缺失不会显示无效日期', () => {
    expect(fullDate()).toBe('')
    expect(fullDate('某个夏天')).toBe('某个夏天')
  })
  it('事情发生的日期保持日历原值', () => {
    expect(fullDate('2026-08-16')).toBe('2026年8月16日')
  })
})
