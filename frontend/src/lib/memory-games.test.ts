import { describe, expect, it } from 'vitest'
import {
  isRevealDue,
  normalizeGameDetail,
  revealPercent,
  statusText,
  submissionAnswers,
  type MemoryGameItem,
} from './memory-games'

describe('memory-games helpers', () => {
  it('normalizes the stable detail contract', () => {
    const detail = normalizeGameDetail({ game: { id: 7 }, items: [{ id: 'a' }], nextCursor: null })
    expect(detail.game.id).toBe(7)
    expect(detail.items).toHaveLength(1)
    expect(detail.mySubmission).toBeNull()
    expect(detail.submissions).toEqual([])
  })
  it('limits partial reveal and detects reveal time', () => {
    expect(revealPercent({ previewPercent: 120 }, false)).toBe(96)
    expect(revealPercent({ previewPercent: 12 }, true)).toBe(100)
    expect(isRevealDue('2026-11-26T00:00:00.000Z', Date.parse('2026-11-26T00:00:01.000Z'))).toBe(
      true,
    )
  })
  it('按题目顺序提交数组，非连续题目 ID 和未填答案不会错位', () => {
    const item = (id: number, position: number): MemoryGameItem => ({
      id,
      position,
      sourcePostId: 5,
      clue: '线索',
      previewPercent: 28,
    })
    const items = [item(80, 1), item(25, 0), item(99, 2)]
    expect(submissionAnswers(items, { '25': '第一题', '80': '第二题' })).toEqual([
      '第一题',
      '第二题',
      '',
    ])
    expect(items[0]?.id).toBe(80)
  })
  it('按服务端状态显示等待揭晓和归档', () => {
    expect(statusText({ status: 'READY' })).toBe('已结束，等待揭晓')
    expect(statusText({ status: 'ARCHIVED' })).toBe('圈子已归档，只读回看')
    expect(statusText({ status: 'WAITING' })).toBe('正在进行')
  })
})
