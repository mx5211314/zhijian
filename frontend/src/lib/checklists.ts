import { isAxiosError } from 'axios'
import { http } from './api'
import { calendarDate } from './calendar-date'
import type { Media, User } from '../types'

export type ChecklistCategory = 'WISH' | 'PREPARATION'
export interface Checklist {
  id: number
  circleId: number
  creator: User
  title: string
  description: string
  category: ChecklistCategory
  revision: number
  totalCount: number
  completedCount: number
  canManage: boolean
  canWrite: boolean
}
export interface ChecklistItem {
  id: number
  listId: number
  creator: User
  title: string
  note: string
  dueOn?: string | null
  status: 'OPEN' | 'DONE'
  assignee?: User | null
  assignedToMe: boolean
  claimed: boolean
  completedAt?: string | null
  revision: number
  memoryPostId?: number | null
  canEdit: boolean
  canClaim: boolean
  canRelease: boolean
  canComplete: boolean
  canReopen: boolean
  canWriteMemory: boolean
}
export interface ChecklistPage {
  items: Checklist[]
  nextCursor?: number | null
}
export interface ChecklistDetail {
  list: Checklist
  items: ChecklistItem[]
  nextCursor?: number | null
}
export interface ListInput {
  title: string
  description: string
  category: ChecklistCategory
}
export interface ItemInput {
  title: string
  note: string
  dueOn?: string | null
}
export interface ChecklistMemoryInput {
  revision: number
  title: string
  body: string
  occurredOn: string
  location: string
  mediaIds: string[]
  mediaCaptions: Record<string, string>
}
export interface ChecklistMemoryResult {
  item: ChecklistItem
  postId: number
}
const path = (circleId: number, listId?: number) =>
  `/circles/${circleId}/checklists${listId ? '/' + listId : ''}`
const itemPath = (circleId: number, listId: number, id: number) =>
  `${path(circleId, listId)}/items/${id}`
export const checklists = {
  lists: (circleId: number, category: string, cursor?: number, signal?: AbortSignal) =>
    http
      .get<ChecklistPage>(path(circleId), { params: { category, cursor }, signal })
      .then((r) => r.data),
  create: (circleId: number, data: ListInput & { requestKey: string }) =>
    http.post<Checklist>(path(circleId), data).then((r) => r.data),
  edit: (circleId: number, id: number, data: ListInput & { revision: number }) =>
    http.patch<Checklist>(path(circleId, id), data).then((r) => r.data),
  remove: (circleId: number, id: number, revision: number) =>
    http.delete(path(circleId, id), { params: { revision } }),
  detail: (circleId: number, id: number, filter: string, cursor?: number, signal?: AbortSignal) =>
    http
      .get<ChecklistDetail>(path(circleId, id), { params: { filter, cursor }, signal })
      .then((r) => r.data),
  add: (circleId: number, listId: number, data: ItemInput & { requestKey: string }) =>
    http.post<ChecklistItem>(path(circleId, listId) + '/items', data).then((r) => r.data),
  editItem: (
    circleId: number,
    listId: number,
    id: number,
    data: ItemInput & { revision: number },
  ) => http.patch<ChecklistItem>(itemPath(circleId, listId, id), data).then((r) => r.data),
  removeItem: (circleId: number, listId: number, id: number, revision: number) =>
    http.delete(itemPath(circleId, listId, id), { params: { revision } }),
  claim: (circleId: number, listId: number, item: ChecklistItem, claimed: boolean) =>
    http
      .put<ChecklistItem>(itemPath(circleId, listId, item.id) + '/claim', {
        claimed,
        revision: item.revision,
      })
      .then((r) => r.data),
  complete: (circleId: number, listId: number, item: ChecklistItem, completed: boolean) =>
    http
      .put<ChecklistItem>(itemPath(circleId, listId, item.id) + '/completion', {
        completed,
        revision: item.revision,
      })
      .then((r) => r.data),
  memory: (circleId: number, listId: number, id: number, data: ChecklistMemoryInput) =>
    http
      .post<ChecklistMemoryResult>(itemPath(circleId, listId, id) + '/memory', data)
      .then((r) => r.data),
}
export function checklistAccessLost(error: unknown) {
  return isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0)
}
export function checklistConflict(error: unknown) {
  return isAxiosError(error) && error.response?.status === 409
}
export function checklistToday(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}
export function checklistOverdue(
  item: Pick<ChecklistItem, 'dueOn' | 'status'>,
  today = checklistToday(),
) {
  return item.status === 'OPEN' && !!item.dueOn && item.dueOn < today
}
export function checklistDateValid(date: string, optional = true) {
  return !date ? optional : !!calendarDate(date) && date >= '2000-01-01' && date <= '2100-12-31'
}
export function checklistMemoryDate(item: ChecklistItem) {
  return item.completedAt ? checklistToday(new Date(item.completedAt)) : checklistToday()
}
export function checklistCaptions(images: Media[]) {
  return Object.fromEntries(images.map((image) => [image.id, image.caption ?? '']))
}
