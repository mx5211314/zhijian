import { describe, expect, it } from 'vitest'
import { remainingTime, recordTime, versionText } from './record-protection'

describe('回收站时间与版本文字', () => {
  it('到期边界不会显示可恢复，临近到期显示分钟', () => {
    expect(remainingTime(0)).toBe('已到期，等待清理')
    expect(remainingTime(-2)).toBe('已到期，等待清理')
    expect(remainingTime(1)).toBe('还可恢复 1 分钟')
    expect(remainingTime(3601)).toBe('还可恢复 2 小时')
    expect(remainingTime(2592000)).toBe('还可恢复 30 天')
  })
  it('服务端 UTC 时间无后缀时按 UTC 解析，已有时区时保持原含义', () => {
    expect(recordTime('2026-11-26T02:00:00')).toBe(recordTime('2026-11-26T02:00:00Z'))
    expect(recordTime('2026-11-26T10:00:00+08:00')).toBe(recordTime('2026-11-26T02:00:00Z'))
  })
  it('对比包括被修改的日期和地点，正文按纯文字保留', () => {
    const text = versionText({
      title: '海边',
      body: '<script>原文</script>',
      occurredOn: '2026-01-02',
      timeLabel: '冬天',
      location: '栈桥',
      linkUrl: 'https://example.test',
    })
    expect(text).toContain('标题：海边')
    expect(text).toContain('<script>原文</script>')
    expect(text).toContain('事情日期：2026-01-02')
    expect(text).toContain('地点：栈桥')
  })
})
