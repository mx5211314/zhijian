import { afterEach, describe, expect, it, vi } from 'vitest'
import { deadlineInput, deadlineIso } from './memory-calls'

afterEach(() => vi.useRealTimers())
describe('征集截止时间', () => {
  it('带时区的截止时间经本地输入往返保持同一时刻', () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-11-26T08:00:00Z'))
    expect(deadlineIso(deadlineInput('2026-11-27T12:30:00Z'))).toBe('2026-11-27T12:30:00.000Z')
  })
  it('拒绝失效和已过去的输入', () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-11-26T08:00:00Z'))
    expect(deadlineInput('invalid')).toBe('')
    expect(() => deadlineIso('invalid')).toThrow('请选择未来的截止时间')
    expect(() => deadlineIso('2026-11-25T08:00')).toThrow('请选择未来的截止时间')
  })
})
