import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BROWSING_MEMORY_KEY, backgroundScrollTop, captureReadingPosition, clearBrowsingMemory, forgetStoryOrigin, markStoryOrigin, positionTop, readBrowsingEntry, storyOriginDate, writeBrowsingEntry } from './browsing-memory'

let owner = { id: 1, grant: 'login-one' }
vi.mock('./local-drafts', () => ({ writingOwner: () => owner }))
const values = new Map<string, string>()
beforeEach(() => {
  owner = { id: 1, grant: 'login-one' }; values.clear()
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) })
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); forgetStoryOrigin() })
const entry = () => ({ state: { search: '海边', period: 'month' }, count: 48, position: { top: 1080, anchor: '8', offset: -40 } })
describe('浏览状态存储与权限边界', () => {
  it('独立保存页面条件、分页深度和内容锚点，不保存正文和照片地址', () => {
    writeBrowsingEntry('album:7', entry())
    expect(readBrowsingEntry('album:7')).toMatchObject(entry())
    expect(readBrowsingEntry('album:8')).toBeUndefined()
    expect(values.get(BROWSING_MEMORY_KEY)).not.toMatch(/body|https:|mediaUrl/)
  })
  it('账号切换和同账号重新登录都不能读到旧位置，清理后无残留', () => {
    writeBrowsingEntry('feed:/', entry())
    owner = { id: 2, grant: 'login-two' }; expect(readBrowsingEntry('feed:/')).toBeUndefined()
    owner = { id: 1, grant: 'new-login' }; expect(readBrowsingEntry('feed:/')).toBeUndefined()
    clearBrowsingMemory(); expect(values.size).toBe(0)
  })
  it('拒绝损坏、过期、非法位置，禁用存储时不影响浏览', () => {
    values.set(BROWSING_MEMORY_KEY, '{bad'); expect(readBrowsingEntry('feed:/')).toBeUndefined()
    writeBrowsingEntry('feed:/', entry())
    const journal = JSON.parse(values.get(BROWSING_MEMORY_KEY)!)
    journal.entries['feed:/'].position.top = -1
    values.set(BROWSING_MEMORY_KEY, JSON.stringify(journal)); expect(readBrowsingEntry('feed:/')).toBeUndefined()
    writeBrowsingEntry('feed:/', entry())
    vi.useFakeTimers(); vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1)
    expect(readBrowsingEntry('feed:/')).toBeUndefined()
    vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('disabled') }, setItem: () => { throw new Error('disabled') }, removeItem: () => { throw new Error('disabled') } })
    expect(() => { writeBrowsingEntry('feed:/', entry()); clearBrowsingMemory() }).not.toThrow()
  })
  it('最多保留40个位置，分页深度有界', () => {
    vi.useFakeTimers()
    for (let index = 0; index < 45; index++) { vi.advanceTimersByTime(1); writeBrowsingEntry('circle:' + index, { ...entry(), count: 5000 }) }
    const journal = JSON.parse(values.get(BROWSING_MEMORY_KEY)!)
    expect(Object.keys(journal.entries)).toHaveLength(40)
    expect(readBrowsingEntry('circle:0')).toBeUndefined()
    expect(readBrowsingEntry('circle:44')?.count).toBe(1200)
  })
  it('内容增删时按锚点偏移恢复，锚点消失后使用原滚动位置', () => {
    const item = { dataset: { postId: '8' }, getBoundingClientRect: () => ({ top: -40, bottom: 300 }) }
    const root = { querySelectorAll: () => [item] } as unknown as ParentNode
    const position = captureReadingPosition(root, '[data-post-id]', 1080)
    expect(position).toEqual({ top: 1080, anchor: '8', offset: -40 })
    item.getBoundingClientRect = () => ({ top: 260, bottom: 600 })
    expect(positionTop(root, '[data-post-id]', position, 1080)).toBe(1380)
    expect(positionTop({ querySelectorAll: () => [] } as unknown as ParentNode, '[data-post-id]', position, 0)).toBe(1080)
  })
  it('详情锁定时读取锁定前背景位置，来源日期只属于对应故事', () => {
    vi.stubGlobal('window', { scrollY: 0 })
    vi.stubGlobal('document', { body: { style: { position: 'fixed', top: '-1300px' } } })
    expect(backgroundScrollTop()).toBe(1300)
    markStoryOrigin(9, '2026-11-27'); expect(storyOriginDate(9)).toBe('2026-11-27'); expect(storyOriginDate(8)).toBeUndefined()
    forgetStoryOrigin(8); expect(storyOriginDate(9)).toBe('2026-11-27')
    forgetStoryOrigin(9); expect(storyOriginDate(9)).toBeUndefined()
  })
})
