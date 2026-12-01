import { describe, expect, it } from 'vitest'
import { archiveImpactMessage, moveCircle, toggleCirclePin } from './circle-organization'
import type { Circle } from '../types'
const circle = (id: number, pinned = false) => ({ id, pinned }) as Circle

describe('个人圈子排序', () => {
  it('置顶保持组内相对顺序且不改写原数据', () => {
    const original = [circle(1), circle(2), circle(3)]
    const next = toggleCirclePin(original, 3)
    expect(next.map(c => c.id)).toEqual([3, 1, 2])
    expect(original[2]?.pinned).toBe(false)
    expect(next[0]?.pinned).toBe(true)
  })
  it('上移下移局限同组，不能越过边界', () => {
    const original = [circle(1, true), circle(2), circle(3)]
    expect(moveCircle(original, 2, -1).map(c => c.id)).toEqual([1, 2, 3])
    expect(moveCircle(original, 3, -1).map(c => c.id)).toEqual([1, 3, 2])
    expect(moveCircle(original, 3, 1)).toEqual(original)
    expect(moveCircle(original, 999, -1)).toEqual(original)
  })
  it('取消置顶后归入普通组', () => {
    const next = toggleCirclePin([circle(1, true), circle(2, true), circle(3)], 1)
    expect(next.map(c => c.id)).toEqual([2, 1, 3])
    expect(next[1]?.pinned).toBe(false)
  })
  it('确认文字完整列出影响与恢复限制', () => {
    const text = archiveImpactMessage({ circleId: 1, memberCount: 5, postCount: 8, photoCount: 12, activeInviteCount: 2, pendingRequestCount: 3, publicLinkCount: 4 })
    for (const fragment of ['5 位成员', '8 件记录', '12 张照片', '2 条有效邀请', '3 个待处理', '4 条公开链接', '只读', '不会恢复', '预览时快照']) expect(text).toContain(fragment)
  })
})
