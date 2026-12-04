import { LOCAL_LOGOUT_EVENT, writingOwner } from './local-drafts'

export const MESSAGE_DRAFT_KEY = 'between:message-drafts:v1'
type Drafts = { owner: string; values: Record<string, string> }
let memory: Drafts = { owner: '', values: {} }
function ownerKey(id: number) {
  const owner = writingOwner()
  return owner ? owner.id === id ? id + ':' + owner.grant : '' : id + ':memory'
}
function read(id: number): Drafts {
  const owner = ownerKey(id)
  if (owner && memory.owner === owner) return memory
  try {
    const stored = JSON.parse(sessionStorage.getItem(MESSAGE_DRAFT_KEY) ?? 'null') as Drafts | null
    if (owner && stored?.owner === owner && stored.values && typeof stored.values === 'object' && !Array.isArray(stored.values)) {
      stored.values = Object.fromEntries(Object.entries(stored.values).filter(([, value]) => typeof value === 'string' && value.length <= 2000).slice(-100))
      memory = stored
      return stored
    }
  } catch { /* 存储受限时使用当前标签页内存。 */ }
  if (!owner || memory.owner !== owner) memory = { owner, values: {} }
  return memory
}
export function readMessageDraft(id: number, target: string) {
  const value = read(id).values[target]
  return typeof value === 'string' ? value.slice(0, 2000) : ''
}
export function saveMessageDraft(id: number, target: string, value: string): boolean {
  if (!target) return true
  const drafts = read(id)
  if (!drafts.owner) return false
  delete drafts.values[target]
  if (value) drafts.values[target] = value.slice(0, 2000)
  drafts.values = Object.fromEntries(Object.entries(drafts.values).slice(-100))
  if (!drafts.owner.endsWith(':memory')) {
    try { sessionStorage.setItem(MESSAGE_DRAFT_KEY, JSON.stringify(drafts)); return true } catch { /* 不影响发送，但更新前需要明确阻止刷新。 */ }
  }
  return false
}
export function clearMessageDrafts() {
  memory = { owner: '', values: {} }
  try { sessionStorage.removeItem(MESSAGE_DRAFT_KEY) } catch { /* 存储可能被禁用。 */ }
}
if (typeof window !== 'undefined') {
  window.addEventListener(LOCAL_LOGOUT_EVENT, clearMessageDrafts)
  window.addEventListener('storage', event => {
    if (event.key === LOCAL_LOGOUT_EVENT || event.key === 'between:writing-owner' || event.key === null) clearMessageDrafts()
  })
}
