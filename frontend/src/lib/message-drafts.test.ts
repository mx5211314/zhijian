import { beforeEach, describe, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ owner: { id: 1, grant: 'first' } }))
vi.mock('./local-drafts', () => ({ LOCAL_LOGOUT_EVENT: 'logout', writingOwner: () => mock.owner }))
import { clearMessageDrafts, readMessageDraft, saveMessageDraft } from './message-drafts'
beforeEach(() => {
  const values = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) })
  mock.owner = { id: 1, grant: 'first' }
  clearMessageDrafts()
})
describe('私信未发送文字', () => {
  it('会话分别保存，发送清除其中一份不影响其他会话', () => {
    expect(saveMessageDraft(1, 'thread:1', '写给第一位朋友')).toBe(true)
    saveMessageDraft(1, 'thread:2', '写给第二位朋友')
    expect(readMessageDraft(1, 'thread:1')).toBe('写给第一位朋友')
    saveMessageDraft(1, 'thread:1', '')
    expect(readMessageDraft(1, 'thread:1')).toBe('')
    expect(readMessageDraft(1, 'thread:2')).toBe('写给第二位朋友')
  })
  it('换账号和重新授权不能读取之前的私信草稿', () => {
    saveMessageDraft(1, 'thread:1', '私密文字')
    mock.owner = { id: 2, grant: 'second' }
    expect(readMessageDraft(2, 'thread:1')).toBe('')
    mock.owner = { id: 1, grant: 'renewed' }
    expect(readMessageDraft(1, 'thread:1')).toBe('')
  })
  it('容量不足回退内存，退出清除所有会话', () => {
    saveMessageDraft(1, 'thread:1', '旧文字')
    vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => { throw new Error('容量不足') })
    expect(saveMessageDraft(1, 'thread:1', '新文字')).toBe(false)
    expect(readMessageDraft(1, 'thread:1')).toBe('新文字')
    clearMessageDrafts()
    expect(readMessageDraft(1, 'thread:1')).toBe('')
  })
})
