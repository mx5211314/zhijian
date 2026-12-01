import { writingOwner } from './local-drafts'

export const BROWSING_MEMORY_KEY = 'between:browsing:v1'
const MAX_AGE = 24 * 60 * 60 * 1000
export interface ReadingPosition {
  top: number
  anchor?: string
  offset?: number
}
export interface BrowsingEntry {
  state: Record<string, unknown>
  count: number
  position: ReadingPosition
  at: number
}
type Journal = { owner: string; entries: Record<string, BrowsingEntry> }
export function browsingMemoryOwner() {
  const owner = writingOwner()
  return owner ? owner.id + ':' + owner.grant : ''
}
function read(): Journal {
  const owner = browsingMemoryOwner()
  try {
    const journal = JSON.parse(sessionStorage.getItem(BROWSING_MEMORY_KEY) ?? 'null') as Journal | null
    if (owner && journal?.owner === owner && journal.entries && typeof journal.entries === 'object' && !Array.isArray(journal.entries)) return journal
  } catch { /* 本机存储不可用时不影响阅读。 */ }
  return { owner, entries: {} }
}
export function readBrowsingEntry(key: string): BrowsingEntry | undefined {
  const entry = read().entries[key]
  if (!entry || !Number.isFinite(entry.at) || Date.now() - entry.at > MAX_AGE || entry.at > Date.now() ||
      !entry.state || typeof entry.state !== 'object' || Array.isArray(entry.state) ||
      !Number.isInteger(entry.count) || entry.count < 0 || entry.count > 1200 ||
      !entry.position || !Number.isFinite(entry.position.top) || entry.position.top < 0 ||
      (entry.position.anchor !== undefined && (typeof entry.position.anchor !== 'string' || entry.position.anchor.length > 200)) ||
      (entry.position.offset !== undefined && !Number.isFinite(entry.position.offset))) return
  return entry
}
export function writeBrowsingEntry(key: string, value: Omit<BrowsingEntry, 'at'>) {
  const journal = read()
  if (!journal.owner) return
  journal.entries[key] = { ...value, count: Math.min(1200, Math.max(0, value.count)), at: Date.now() }
  journal.entries = Object.fromEntries(Object.entries(journal.entries)
    .filter(([, entry]) => entry && Number.isFinite(entry.at) && Date.now() - entry.at <= MAX_AGE)
    .sort((a, b) => b[1].at - a[1].at).slice(0, 40))
  try { sessionStorage.setItem(BROWSING_MEMORY_KEY, JSON.stringify(journal)) } catch { /* 容量不足时跳过。 */ }
}
export function clearBrowsingMemory() {
  forgetStoryOrigin()
  try { sessionStorage.removeItem(BROWSING_MEMORY_KEY) } catch { /* 无痕或禁用存储。 */ }
}
export function backgroundScrollTop() {
  if (typeof window === 'undefined') return 0
  const body = document.body
  return body.style.position === 'fixed' ? Math.max(0, -parseFloat(body.style.top || '0')) : window.scrollY
}
export function captureReadingPosition(root: ParentNode, selector: string, top: number): ReadingPosition {
  const elements = Array.from(root.querySelectorAll<HTMLElement>(selector))
  const element = elements.find(item => item.getBoundingClientRect().bottom > 0)
  return element ? { top, anchor: element.dataset.photoId ?? element.dataset.postId, offset: element.getBoundingClientRect().top } : { top }
}
export function positionTop(root: ParentNode, selector: string, position: ReadingPosition, current: number) {
  const element = position.anchor ? Array.from(root.querySelectorAll<HTMLElement>(selector))
    .find(item => (item.dataset.photoId ?? item.dataset.postId) === position.anchor) : undefined
  return element ? Math.max(0, current + element.getBoundingClientRect().top - (position.offset ?? 0)) : position.top
}

export interface StoryOrigin { postId: number; date: string }
let storyOrigin: StoryOrigin | undefined
export function markStoryOrigin(postId: number, date?: string) {
  storyOrigin = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { postId, date } : undefined
}
export function storyOriginDate(postId: number) { return storyOrigin?.postId === postId ? storyOrigin.date : undefined }
export function forgetStoryOrigin(postId?: number) { if (!postId || storyOrigin?.postId === postId) storyOrigin = undefined }
