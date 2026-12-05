import { http } from './api'

export type HabitVisibility = 'SELF' | 'CIRCLE'
export type HabitKind = 'WEEKLY' | 'DAILY' | 'TRAVEL'
export interface CommonHabit {
  id: number
  circleId: number
  kind: HabitKind
  title: string
  prompt: string
  visibility: HabitVisibility
  startDate: string
  endDate: string
  status: 'ACTIVE' | 'UPCOMING' | 'ENDED'
  revision: number
  canManage: boolean
  canWrite: boolean
  finishedAt: string | null
}
export interface HabitEntry {
  id: number
  authorId: number
  authorName: string
  entryDate: string
  content: string
  visibility: HabitVisibility
  skipped: boolean
  mine: boolean
  revision: number | null
}
export interface HabitPage { items: CommonHabit[]; nextCursor: number | null; today: string }
export interface HabitDetail {
  habit: CommonHabit
  myEntries: HabitEntry[]
  entries: HabitEntry[]
  nextCursor: number | null
  sharedRecap: string | null
  personalRecap: string | null
  today: string
}
export interface TravelInput {
  title: string
  prompt: string
  startDate: string
  endDate: string
  visibility: HabitVisibility
}
export interface HabitEntryInput { revision: number; content: string; visibility: HabitVisibility; skipped: boolean }
const path = (circle: number, id?: number) => '/circles/' + circle + '/habits' + (id == null ? '' : '/' + id)
export const commonHabits = {
  weekly: async (circle: number, signal?: AbortSignal) =>
    (await http.post<{ question: HabitDetail | null }>(path(circle) + '/weekly', undefined, { signal })).data,
  current: async (circle: number) => (await http.post<HabitPage>(path(circle) + '/current')).data,
  list: async (circle: number, cursor?: number) => (await http.get<HabitPage>(path(circle), { params: { cursor } })).data,
  detail: async (circle: number, id: number, cursor?: number) =>
    (await http.get<HabitDetail>(path(circle, id), { params: { cursor } })).data,
  create: async (circle: number, input: TravelInput) => (await http.post<HabitDetail>(path(circle), input)).data,
  edit: async (circle: number, habit: CommonHabit, title: string, prompt: string) =>
    (await http.patch<HabitDetail>(path(circle, habit.id), { revision: habit.revision, title, prompt })).data,
  finish: async (circle: number, habit: CommonHabit) =>
    (await http.post<HabitDetail>(path(circle, habit.id) + '/finish', { revision: habit.revision })).data,
  save: async (circle: number, id: number, date: string, input: HabitEntryInput) =>
    (await http.put<HabitDetail>(path(circle, id) + '/entries/' + date, input)).data,
  remove: async (circle: number, id: number, entry: HabitEntry) =>
    (await http.delete<HabitDetail>(path(circle, id) + '/entries/' + entry.entryDate, { params: { revision: entry.revision } })).data,
}
export const habitKindText: Record<HabitKind, string> = { WEEKLY: '每周一个问题', DAILY: '今日一句话', TRAVEL: '旅行每日记录' }
export const habitStatusText = { ACTIVE: '进行中', UPCOMING: '还未开始', ENDED: '已收好' }
export function habitEntryDate(habit: CommonHabit, today: string): string {
  return habit.kind === 'WEEKLY' ? habit.startDate : today < habit.startDate ? habit.startDate : today > habit.endDate ? habit.endDate : today
}
export function habitDateText(date: string): string {
  const parts = date.split('-').map(Number)
  return parts.length === 3 ? parts[1] + '月' + parts[2] + '日' : date
}
