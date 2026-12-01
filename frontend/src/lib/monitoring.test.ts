import { describe, expect, it } from 'vitest'
import { monitoringMillis, monitoringPercent } from './monitoring'

describe('监控数字显示', () => {
  it('无样本与零失败率明确区分', () => {
    expect(monitoringPercent(null)).toBe('暂无样本')
    expect(monitoringPercent(undefined)).toBe('暂无样本')
    expect(monitoringPercent(0)).toBe('0%')
    expect(monitoringPercent(0.125)).toBe('12.5%')
    expect(monitoringPercent(Number.NaN)).toBe('暂无样本')
  })
  it('毫秒单位与空读数', () => {
    expect(monitoringMillis(null)).toBe('暂无样本')
    expect(monitoringMillis(0)).toBe('0 ms')
    expect(monitoringMillis(42.56)).toBe('42.6 ms')
  })
})
