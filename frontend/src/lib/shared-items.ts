import { isAxiosError } from 'axios'
import { http } from './api'

export interface ItemPerson { id: number; displayName: string }
export interface ItemPhoto { id: string; url: string; width: number; height: number }
export interface SharedItem {
  id: number; circleId: number; name: string; description: string
  owner: ItemPerson; custodian: ItemPerson
  status: 'AVAILABLE' | 'RESERVED' | 'BORROWED' | 'UNAVAILABLE'
  revision: number; photos: ItemPhoto[]; canManage: boolean; canApply: boolean; writable: boolean
}
export interface ItemLoan {
  id: number; borrower: ItemPerson; startsOn: string; dueOn: string; note: string
  status: 'PENDING' | 'APPROVED' | 'BORROWED' | 'RETURNED' | 'REJECTED' | 'CANCELLED'
  revision: number; overdue: boolean; canDecide: boolean; canCancel: boolean
  canHandover: boolean; canReturn: boolean; canExtend: boolean
}
export interface ItemHandover {
  id: number; loanId: number; kind: 'OUT' | 'RETURN' | 'EXTEND'; note: string; actor: ItemPerson
  previousDueOn?: string; dueOn?: string; createdAt: string; photos: ItemPhoto[]
}
export interface SharedItemDetail { item: SharedItem; loans: ItemLoan[]; handovers: ItemHandover[] }
export interface SharedItemPage { items: SharedItem[]; nextCursor?: number | null }
export interface SharedItemNotice {
  id: number; circleId: number; itemId: number; itemName: string; loanId: number
  kind: string; dueOn?: string; read: boolean; createdAt: string
}
export interface ItemMetadata { name: string; description: string; custodianId: number }
export const itemStatus = { AVAILABLE: '可借用', RESERVED: '待借出交接', BORROWED: '借用中', UNAVAILABLE: '暂停借用' }
export const loanStatus = { PENDING: '等待物主确认', APPROVED: '已同意 · 待交接', BORROWED: '借用中', RETURNED: '已归还', REJECTED: '未同意', CANCELLED: '已取消' }
export const handoverKind = { OUT: '借出交接', RETURN: '归还交接', EXTEND: '归还延期' }
export const itemNoticeLabel: Record<string, string> = {
  REQUEST: '有新的借用申请', APPROVED: '借用申请已同意', REJECTED: '借用申请未通过', CANCELLED: '借用已取消',
  BORROWED: '已完成借出交接', RETURNED: '已确认归还', EXTENDED: '归还时间已延长', DUE: '到了约定归还时间',
}
const path = (circleId: number, id?: number) => '/circles/' + circleId + '/shared-items' + (id === undefined ? '' : '/' + id)
const loanPath = (circleId: number, id: number, loanId: number) => path(circleId, id) + '/loans/' + loanId
function multipart(data: object, photos: File[]) {
  const form = new FormData()
  form.append('data', new Blob([JSON.stringify(data)], { type: 'application/json' }))
  photos.forEach(photo => form.append('photos', photo))
  return form
}
export const sharedItems = {
  list: (circleId: number, params: { filter?: string; search?: string; cursor?: number } = {}, signal?: AbortSignal) =>
    http.get<SharedItemPage>(path(circleId), { params, signal }).then(r => r.data),
  detail: (circleId: number, id: number, signal?: AbortSignal) => http.get<SharedItemDetail>(path(circleId, id), { signal }).then(r => r.data),
  create: (circleId: number, data: ItemMetadata & { requestKey: string }, photos: File[]) =>
    http.post<SharedItem>(path(circleId), multipart(data, photos), { timeout: 120000 }).then(r => r.data),
  edit: (circleId: number, id: number, data: ItemMetadata & { revision: number; replacePhotos: boolean }, photos: File[]) =>
    http.patch<SharedItem>(path(circleId, id), multipart(data, photos), { timeout: 120000 }).then(r => r.data),
  remove: (circleId: number, id: number, revision: number) => http.delete(path(circleId, id), { params: { revision } }),
  apply: (circleId: number, id: number, data: { startsOn: string; dueOn: string; note: string; requestKey: string }) =>
    http.post<ItemLoan>(path(circleId, id) + '/loans', data).then(r => r.data),
  decide: (circleId: number, id: number, loan: ItemLoan, approved: boolean) =>
    http.post<ItemLoan>(loanPath(circleId, id, loan.id) + '/decision', { approved, revision: loan.revision }).then(r => r.data),
  cancel: (circleId: number, id: number, loan: ItemLoan) =>
    http.post<ItemLoan>(loanPath(circleId, id, loan.id) + '/cancel', { revision: loan.revision }).then(r => r.data),
  handover: (circleId: number, id: number, loanId: number, data: { kind: 'OUT' | 'RETURN'; note: string; revision: number; requestKey: string }, photos: File[]) =>
    http.post<ItemLoan>(loanPath(circleId, id, loanId) + '/handover', multipart(data, photos), { timeout: 120000 }).then(r => r.data),
  extend: (circleId: number, id: number, loan: ItemLoan, data: { dueOn: string; note: string }) =>
    http.post<ItemLoan>(loanPath(circleId, id, loan.id) + '/extend', { ...data, revision: loan.revision }).then(r => r.data),
  notices: (circleId?: number, signal?: AbortSignal) => http.get<SharedItemNotice[]>('/shared-item-notices', { params: { circleId }, signal }).then(r => r.data),
  readNotice: (id: number) => http.put('/shared-item-notices/' + id + '/read'),
}
export function sharedItemAccessLost(error: unknown) { return isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0) }
export function sharedItemConflict(error: unknown) { return isAxiosError(error) && error.response?.status === 409 }
export function sharedItemPhotoProblem(photos: Pick<File, 'name' | 'size' | 'type'>[]) {
  if (photos.length > 3) return '每次最多选择三张照片。'
  if (photos.some(p => !p.size || !/[.](jpe?g|png)$/i.test(p.name) || !['image/jpeg', 'image/png', ''].includes(p.type))) return '请选择非空的 JPG 或 PNG 图片。'
  if (photos.reduce((n, p) => n + p.size, 0) > 8 * 1024 * 1024) return '这组照片合计需在 8 MB 以内。'
  return ''
}
export function itemToday(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date)
  return ['year', 'month', 'day'].map(type => parts.find(p => p.type === type)!.value).join('-')
}
export function itemDateProblem(start: string, due: string, today = itemToday()) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(start) || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(due)) return '请选择借用和归还日期。'
  if (start < today) return '借用日期不能早于今天。'
  if (due < start) return '预计归还日期不能早于借用日期。'
  return ''
}
