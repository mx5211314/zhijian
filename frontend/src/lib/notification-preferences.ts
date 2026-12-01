import { http } from './api'

export interface NotificationSettings {
  commentEnabled: boolean
  replyEnabled: boolean
  mentionEnabled: boolean
  contributionEnabled: boolean
  activityEnabled: boolean
  anniversaryEnabled: boolean
  inAppEnabled: boolean
  emailEnabled: boolean
  announcementInApp: boolean
  announcementEmail: boolean
  quietEnabled: boolean
  quietStart: string
  quietEnd: string
  timeZone: string
  repeatMinutes: number
  revision: number
}
export interface MutedCircle {
  circleId: number
  circleName: string
  muted: boolean
  mutedUntil?: string
}
export interface NotificationPreferenceView {
  settings: NotificationSettings
  emailAvailable: boolean
  emailVerified: boolean
  circles: MutedCircle[]
}
export interface NotificationAttention {
  responseIds: number[]
  occasionIds: number[]
  announcementCount: number
}
export const notificationPreferences = {
  get: () => http.get<NotificationPreferenceView>('/notifications/preferences').then((r) => r.data),
  save: (settings: NotificationSettings) =>
    http.put<NotificationPreferenceView>('/notifications/preferences', settings).then((r) => r.data),
  mute: (id: number, durationMinutes: number) =>
    http.put<NotificationPreferenceView>(`/notifications/circles/${id}/mute`, { durationMinutes }).then((r) => r.data),
  unmute: (id: number) =>
    http.delete<NotificationPreferenceView>(`/notifications/circles/${id}/mute`).then((r) => r.data),
  attention: () => http.get<NotificationAttention>('/notifications/attention').then((r) => r.data),
}
