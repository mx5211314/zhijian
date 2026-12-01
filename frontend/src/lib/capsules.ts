import { isAxiosError } from 'axios'
import { http } from './api'
import type { Media, User } from '../types'

export type CapsuleMode = 'SELF' | 'FRIENDS' | 'GROUP'
export type CapsuleFilter = 'ALL' | 'SEALED' | 'OPENED'
export interface CapsuleEntry { id: number; author: User; body: string; sealedAt: string; images: Media[] }
export interface Capsule {
  id: number; circleId?: number | null; circleName?: string | null; mode: CapsuleMode; title: string; creator: User
  opensOn: string; opensAt: string; createdAt: string; opened: boolean; canContribute: boolean; mySealed: boolean; sealedCount: number
  participants: { user: User; canWrite: boolean; sealed: boolean; active: boolean }[]; entries: CapsuleEntry[]
}
export interface CapsuleInput { mode: CapsuleMode; circleId?: number | null; recipientIds: number[]; title: string; opensOn: string; body: string; mediaIds: string[]; requestKey: string }
export interface CapsuleSeal { body: string; mediaIds: string[]; requestKey: string }
export interface CapsuleNotice { id: number; capsuleId: number; title: string; kind: 'INVITED' | 'OPENED'; opensOn: string; read: boolean; createdAt: string }
export const capsules = {
  list: (params: { circleId?: number; filter: CapsuleFilter; cursor?: number }, signal?: AbortSignal) => http.get<{ items: Capsule[]; nextCursor?: number | null }>('/capsules', { params, signal }).then(r => r.data),
  detail: (id: number, signal?: AbortSignal) => http.get<Capsule>(`/capsules/${id}`, { signal }).then(r => r.data),
  recipients: (circleId: number, signal?: AbortSignal) => http.get<User[]>('/capsules/recipients', { params: { circleId }, signal }).then(r => r.data),
  create: (input: CapsuleInput) => http.post<Capsule>('/capsules', input).then(r => r.data),
  seal: (id: number, input: CapsuleSeal) => http.post<Capsule>(`/capsules/${id}/entries`, input).then(r => r.data),
  notices: () => http.get<CapsuleNotice[]>('/capsules/notices').then(r => r.data),
  read: (ids: number[]) => http.put('/capsules/notices/read', { ids }),
}
export const capsuleModes: Record<CapsuleMode, string> = { SELF: '留给自己', FRIENDS: '送给圈友', GROUP: '一起封存' }
export function capsuleAccessLost(error: unknown) { return isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0) }
export function capsuleUncertain(error: unknown) { return !isAxiosError(error) || !error.response || error.response.status >= 500 }
export function capsuleToday(now = Date.now()) { return new Date(now + 8 * 3600000).toISOString().slice(0, 10) }
export function capsuleTomorrow(now = Date.now()) { return capsuleToday(now + 86400000) }
export function capsuleMaxDate(now = Date.now()) { const date = new Date(now + 8 * 3600000); const year = date.getUTCFullYear() + 10; const month = date.getUTCMonth(); const day = date.getUTCDate(); date.setUTCFullYear(year, month, 1); date.setUTCDate(Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())); return date.toISOString().slice(0, 10) }
export function capsuleDateTime(value: string) { return new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) }
export function capsuleDays(date: string, now = Date.now()) { return Math.max(0, Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(capsuleToday(now) + 'T00:00:00Z')) / 86400000)) }
