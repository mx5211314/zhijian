import { http } from './api'
import type { Notification, NotificationPage, OccasionNotice } from '../types'

export type InteractionCategory = 'comments' | 'mentions' | 'contributions'
export type NotificationCategory = InteractionCategory | 'activities'
export type CategoryCounts = Record<NotificationCategory, number>
export type CategoryItem = Notification | OccasionNotice
export interface CategoryPage {
  items: CategoryItem[]
  nextCursor?: number | null
  unreadCount: number
}

export const notificationCategories = {
  counts: (signal?: AbortSignal) =>
    http
      .get<CategoryCounts>('/notifications/categories', { signal })
      .then((response) => response.data),
  page: (
    category: NotificationCategory,
    cursor?: number,
    signal?: AbortSignal,
  ): Promise<CategoryPage> =>
    category === 'activities'
      ? http
          .get<CategoryPage>('/occasion-notices/registrations', { params: { cursor }, signal })
          .then((response) => response.data)
      : http
          .get<NotificationPage>('/notifications/page', { params: { category, cursor }, signal })
          .then((response) => response.data),
  read: (category: NotificationCategory, ids: number[]) =>
    http.put(category === 'activities' ? '/occasion-notices/read' : '/notifications/read', { ids }),
}

export const categoryLabels: Record<NotificationCategory, string> = {
  comments: '评论与回复',
  mentions: '@提及',
  contributions: '共同回忆补充',
  activities: '活动报名',
}
