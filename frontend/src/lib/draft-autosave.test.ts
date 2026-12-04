import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  announceDraftRevision,
  DRAFT_REVISION_EVENT,
  draftTime,
  readDraftRevision,
  recentDrafts,
  savedTime,
  shortSavedTime,
} from './draft-autosave'
import type { Draft } from '../types'

afterEach(() => vi.unstubAllGlobals())
describe('草稿保存时间和最近编辑排序', () => {
  it('服务端无时区时间按 UTC 解释，有时区时间保留原语义', () => {
    expect(draftTime('2026-11-27T02:00:00')).toBe(Date.parse('2026-11-27T02:00:00Z'))
    expect(draftTime('2026-11-27T10:00:00+08:00')).toBe(draftTime('2026-11-27T02:00:00Z'))
    expect(savedTime('invalid')).toBe('')
    expect(savedTime('2026-11-27T02:00:00')).toContain('2026')
    const sample = Date.parse('2026-12-01T14:05:00+08:00')
    expect(shortSavedTime('invalid', sample)).toBe('')
    expect(shortSavedTime(sample, Date.parse('2026-12-01T20:30:00+08:00'))).toBe('14:05')
    expect(shortSavedTime(Date.parse('2026-11-27T09:08:00+08:00'), sample)).toBe('11-27 09:08')
  })
  it('最近编辑优先，相同时间以 id 倒序，不修改原数组', () => {
    const rows = [
      { id: 1, updatedAt: '2026-11-27T01:00:00' },
      { id: 2, updatedAt: '2026-11-27T03:00:00Z' },
      { id: 3, updatedAt: '2026-11-27T03:00:00' },
    ] as Draft[]
    expect(recentDrafts(rows).map((item) => item.id)).toEqual([3, 2, 1])
    expect(rows.map((item) => item.id)).toEqual([1, 2, 3])
  })
  it('只广播身份和修订信息，不能携带正文，损坏通知被忽略', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { setItem })
    const notice = { ownerId: 1, kind: 'draft' as const, remoteId: 3, revision: 4 }
    announceDraftRevision(notice)
    expect(setItem.mock.calls[0]?.[0]).toBe(DRAFT_REVISION_EVENT)
    expect(Object.keys(JSON.parse(setItem.mock.calls[0]![1]))).toEqual([
      'ownerId',
      'kind',
      'remoteId',
      'revision',
      'nonce',
    ])
    expect(readDraftRevision(setItem.mock.calls[0]![1])).toMatchObject(notice)
    for (const value of [
      null,
      'broken',
      '{}',
      JSON.stringify({ ...notice, ownerId: -1 }),
      JSON.stringify({ ...notice, revision: -1 }),
    ])
      expect(readDraftRevision(value)).toBeUndefined()
  })
  it('通知存储不可用不会使已完成的保存失败', () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new Error('不可用')
      },
    })
    expect(() =>
      announceDraftRevision({ ownerId: 1, kind: 'draft', remoteId: 1, revision: 1 }),
    ).not.toThrow()
  })
})
