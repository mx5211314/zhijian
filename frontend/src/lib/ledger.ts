import { isAxiosError } from 'axios'
import { http } from './api'
import type { Member } from '../types'

export interface LedgerParticipant { userId: number; displayName: string; active: boolean }
export interface LedgerShare { userId: number; amount: string }
export interface LedgerExpense {
  id: number; purpose: string; amount: string; payerId: number; recordedBy: number; occurredOn: string
  splitMode: 'EQUAL' | 'CUSTOM'; shares: LedgerShare[]; createdAt: string; updatedAt: string
  voidedBy: number | null; voidedAt: string | null; voidReason: string; canManage: boolean
}
export interface LedgerBalance { userId: number; owed: string; paid: string; sent: string; received: string; net: string }
export interface LedgerTransfer { fromUserId: number; toUserId: number; amount: string; canConfirm: boolean }
export interface LedgerSettlement {
  id: number; fromUserId: number; toUserId: number; amount: string; note: string; confirmedBy: number
  confirmedAt: string; reversedBy: number | null; reversedAt: string | null; reverseReason: string; canReverse: boolean
}
export interface LedgerSummary {
  id: number; circleId: number; title: string; description: string; total: string; expenseCount: number
  participantCount: number; myNet: string; settled: boolean; updatedAt: string
}
export interface LedgerDetail {
  id: number; circleId: number; creatorId: number; title: string; description: string; revision: number
  canWrite: boolean; expensesLocked: boolean; participants: LedgerParticipant[]; expenses: LedgerExpense[]
  total: string; balances: LedgerBalance[]; transfers: LedgerTransfer[]; settlements: LedgerSettlement[]; createdAt: string
}
export interface LedgerExpenseInput {
  purpose: string; amount: string; payerId: number; occurredOn: string; splitMode: 'EQUAL' | 'CUSTOM'
  shares: { userId: number; amount?: string }[]; revision: number; requestKey?: string
}
export interface LedgerSettleInput {
  fromUserId: number; toUserId: number; amount: string; note: string; confirmed: boolean; revision: number; requestKey: string
}
const path = (circle: number, id?: number) => '/circles/' + circle + '/ledgers' + (id === undefined ? '' : '/' + id)
export const ledgerApi = {
  members: (circle: number, signal?: AbortSignal) => http.get<Member[]>('/circles/' + circle + '/mentionable-members', { signal }).then(r => r.data),
  list: (circle: number, cursor?: number, signal?: AbortSignal) => http.get<{ items: LedgerSummary[]; nextCursor: number | null }>(path(circle), { params: { cursor }, signal }).then(r => r.data),
  detail: (circle: number, id: number, signal?: AbortSignal) => http.get<LedgerDetail>(path(circle, id), { signal }).then(r => r.data),
  create: (circle: number, data: { title: string; description: string; participantIds: number[]; requestKey: string }) => http.post<LedgerDetail>(path(circle), data).then(r => r.data),
  addExpense: (circle: number, id: number, data: LedgerExpenseInput) => http.post<LedgerDetail>(path(circle, id) + '/expenses', data).then(r => r.data),
  editExpense: (circle: number, id: number, expense: number, data: LedgerExpenseInput) => http.patch<LedgerDetail>(path(circle, id) + '/expenses/' + expense, data).then(r => r.data),
  voidExpense: (circle: number, id: number, expense: number, revision: number, reason: string) => http.post<LedgerDetail>(path(circle, id) + '/expenses/' + expense + '/void', { revision, reason }).then(r => r.data),
  settle: (circle: number, id: number, data: LedgerSettleInput) => http.post<LedgerDetail>(path(circle, id) + '/settlements', data).then(r => r.data),
  reverse: (circle: number, id: number, settlement: number, revision: number, reason: string) => http.post<LedgerDetail>(path(circle, id) + '/settlements/' + settlement + '/reverse', { revision, reason }).then(r => r.data),
}
export function ledgerAccessLost(error: unknown) { return isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0) }
export function ledgerConflict(error: unknown) { return isAxiosError(error) && error.response?.status === 409 }
export function ledgerUncertain(error: unknown) { return !isAxiosError(error) || !error.response || error.response.status >= 500 }

export function amountCents(value: string, allowZero = false): number | undefined {
  if (!/^(?:0|[1-9][0-9]{0,5})(?:[.][0-9]{1,2})?$/.test(value)) return
  const [whole = '', decimal = ''] = value.split('.')
  const cents = Number(whole) * 100 + Number(decimal.padEnd(2, '0'))
  return cents > 0 || (allowZero && cents === 0) ? cents : undefined
}
export function centsAmount(cents: number) {
  return (cents < 0 ? '-' : '') + Math.floor(Math.abs(cents) / 100) + '.' + String(Math.abs(cents) % 100).padStart(2, '0')
}
export function equalShares(cents: number, userIds: number[]): LedgerShare[] {
  const ids = [...new Set(userIds)].sort((a, b) => a - b)
  return ids.map((userId, i) => ({ userId, amount: centsAmount(Math.floor(cents / ids.length) + (i < cents % ids.length ? 1 : 0)) }))
}
export function netLabel(net: string) {
  if (net === '0.00' || net === '-0.00') return '已平账'
  return net.startsWith('-') ? '待付 ¥' + net.slice(1) : '待收 ¥' + net
}
export function ledgerToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) }
