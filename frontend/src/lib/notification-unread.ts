import { http } from './api'

export const notificationCategories = ['items', 'capsules', 'occasions', 'requests', 'announcements', 'comments', 'mentions', 'contributions', 'activities', 'security'] as const
export type NotificationCategory = (typeof notificationCategories)[number] | 'responses'
export type NotificationCounts = Record<NotificationCategory, number>
export interface UnreadSummary { total: number; categories: NotificationCounts }
export interface CategoryReadResult {
  category: NotificationCategory
  markedCount: number
  ids: number[]
  announcements: { id: number; revision: number }[]
}
export const notificationUnread = {
  summary: () => http.get<UnreadSummary>('/notifications/unread').then(r => r.data),
  read: (category: NotificationCategory) =>
    http.put<CategoryReadResult>(`/notifications/categories/${category}/read`).then(r => r.data),
}
