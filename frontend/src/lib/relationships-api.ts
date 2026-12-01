import { http } from './api'

export type RelationshipVisibility = 'PRIVATE' | 'FRIEND'
export interface RelationshipPerson { id: number; displayName: string }
export interface RelationshipInput {
  friendName: string
  friendUserId: number | null
  firstMetOn: string | null
  firstMetPlace: string
  meetingVisibility: RelationshipVisibility
  revision: number
}
export interface RelationshipSummary extends RelationshipInput { id: number; updatedAt: string }
export interface RelationshipEntryInput {
  kind: 'EXPERIENCE' | 'PREFERENCE'
  category: string
  title: string
  body: string
  occurredOn: string | null
  location: string
  postId: number | null
  visibility: RelationshipVisibility
  revision: number
}
export interface RelationshipEntry extends RelationshipEntryInput { id: number; postTitle: string | null }
export interface RelationshipArchive extends RelationshipSummary {
  canShare: boolean
  linkedFriendName: string | null
  entries: RelationshipEntry[]
}
export interface RelationshipRecord { id: number; title: string; excerpt: string; occurredOn: string | null; location: string; kind: string }
export interface RelationshipPage<T> { items: T[]; nextCursor: string | null }
export interface ReceivedRelationshipSummary { id: number; ownerName: string }
export interface ReceivedRelationship extends ReceivedRelationshipSummary {
  firstMetOn: string | null
  firstMetPlace: string
  entries: Omit<RelationshipEntry, 'visibility' | 'revision'>[]
}
export interface RelationshipMemoryList {
  items: { key: string; source: string; title: string; body: string; occurredOn: string | null; location: string; postId: number | null }[]
  hasMoreEntries: boolean
  nextRecordsCursor: string | null
}
const base = '/relationship-archives'
export const relationshipsApi = {
  list: (search = '', cursor?: string, signal?: AbortSignal) =>
    http.get<RelationshipPage<RelationshipSummary>>(base, { params: { search, cursor }, signal }).then(r => r.data),
  people: () => http.get<RelationshipPerson[]>(base + '/people').then(r => r.data),
  get: (id: number, signal?: AbortSignal) => http.get<RelationshipArchive>(base + '/' + id, { signal }).then(r => r.data),
  create: (input: RelationshipInput) => http.post<RelationshipArchive>(base, input).then(r => r.data),
  edit: (id: number, input: RelationshipInput) => http.put<RelationshipArchive>(base + '/' + id, input).then(r => r.data),
  remove: (id: number) => http.delete(base + '/' + id),
  addEntry: (id: number, input: RelationshipEntryInput) => http.post<RelationshipEntry>(base + '/' + id + '/entries', input).then(r => r.data),
  editEntry: (id: number, entryId: number, input: RelationshipEntryInput) => http.put<RelationshipEntry>(base + '/' + id + '/entries/' + entryId, input).then(r => r.data),
  removeEntry: (id: number, entryId: number) => http.delete(base + '/' + id + '/entries/' + entryId),
  records: (id: number, cursor?: string, signal?: AbortSignal) => http.get<RelationshipPage<RelationshipRecord>>(base + '/' + id + '/records', { params: { cursor }, signal }).then(r => r.data),
  memoryList: (id: number) => http.get<RelationshipMemoryList>(base + '/' + id + '/memory-list').then(r => r.data),
  received: (signal?: AbortSignal) => http.get<ReceivedRelationshipSummary[]>(base + '/received', { signal }).then(r => r.data),
  receivedDetail: (id: number, signal?: AbortSignal) => http.get<ReceivedRelationship>(base + '/received/' + id, { signal }).then(r => r.data),
}
