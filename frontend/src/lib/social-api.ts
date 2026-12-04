import { http } from './api'
import type { AvatarColor, PublicPost, ReportReason } from '../types'

export interface Page<T> {
  items: T[]
  nextCursor?: number | null
}
export interface Person {
  id: number
  displayName: string
  avatarColor: AvatarColor
}
export interface Author {
  key: string
  displayName: string
  avatarColor: AvatarColor
  following: boolean
  mine: boolean
}
export interface Preference {
  receiveMode: 'REQUESTS' | 'CIRCLE' | 'NOBODY'
  interests: string[]
}
export interface Message {
  id: number
  mine: boolean
  body: string
  removed: boolean
  createdAt: string
}
export interface Conversation {
  id: number
  peer: Person
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REFUSED'
  incoming: boolean
  blocked: boolean
  canSend: boolean
  unreadCount: number
  preview: string
  updatedAt: string
}
export interface ConversationPage extends Page<Conversation> {
  nextPageToken?: string | null
}
export interface MessageThread {
  conversation: Conversation
  messages: Message[]
  nextCursor?: number | null
}
export interface MessageReport {
  id: number
  messageId: number
  reason: ReportReason
  details: string
  status: string
  reviewNote: string
  createdAt: string
}
export interface ReviewItem {
  report: MessageReport
  body: string
}
export interface DiscoverStatus {
  active: boolean
  tags: string[]
}
export interface DiscoverPost {
  id: number
  token: string
  author: Author
  tags: string[]
  recommendation: string
  post: PublicPost
}
export interface PublicActivity {
  key: string
  author: Author
  title: string
  description: string
  startsAt: string
  endsAt: string
  location: string
  tags: string[]
  revision: number
  active: boolean
  recommendation: string
}
export interface ActivityInput {
  title: string
  description: string
  startsAt: string
  endsAt: string
  location: string
  tags: string[]
  confirmed: boolean
  requestKey?: string
  revision?: number
}
export type DiscoverMode = 'latest' | 'following' | 'recommended'
export interface DiscoveryQuery {
  mode?: DiscoverMode
  search?: string
  tag?: string
  author?: string
  cursor?: number
  mine?: boolean
}
export const socialApi = {
  settings: () => http.get<Preference>('/messages/settings').then((r) => r.data),
  setReceive: (receiveMode: Preference['receiveMode']) =>
    http.put<Preference>('/messages/settings', { receiveMode }).then((r) => r.data),
  contacts: () => http.get<Person[]>('/messages/contacts').then((r) => r.data),
  conversations: (cursor?: number, pageToken?: string) =>
    http
      .get<ConversationPage>('/messages/conversations', { params: pageToken ? { pageToken } : { cursor } })
      .then((r) => r.data),
  thread: (id: number, before?: number) =>
    http
      .get<MessageThread>('/messages/conversations/' + id, { params: { before } })
      .then((r) => r.data),
  start: (data: { targetUserId?: number; authorKey?: string; body: string; requestKey: string }) =>
    http.post<MessageThread>('/messages/conversations', data).then((r) => r.data),
  send: (id: number, body: string, requestKey: string) =>
    http
      .post<MessageThread>('/messages/conversations/' + id + '/messages', { body, requestKey })
      .then((r) => r.data),
  decide: (id: number, action: 'ACCEPT' | 'DECLINE' | 'REFUSE') =>
    http
      .post<MessageThread>('/messages/conversations/' + id + '/decision', { action })
      .then((r) => r.data),
  read: (id: number, messageId: number) =>
    http.put('/messages/conversations/' + id + '/read', { messageId }),
  block: (id: number) => http.post('/messages/conversations/' + id + '/block'),
  report: (messageId: number, reason: ReportReason, details: string) =>
    http
      .post<MessageReport>('/messages/reports', { messageId, reason, details })
      .then((r) => r.data),
  reports: (cursor?: number) =>
    http.get<Page<MessageReport>>('/messages/reports', { params: { cursor } }).then((r) => r.data),
  reviewQueue: (cursor?: number) =>
    http
      .get<Page<ReviewItem>>('/moderation/message-reports', { params: { cursor } })
      .then((r) => r.data),
  review: (id: number, action: 'REMOVE' | 'DISMISS', note: string) =>
    http.post('/moderation/message-reports/' + id + '/decision', { action, note }),
  preferences: () => http.get<Preference>('/discovery/preferences').then((r) => r.data),
  setInterests: (interests: string[]) =>
    http.put<Preference>('/discovery/preferences', { interests }).then((r) => r.data),
  discoveryStatus: (id: number) =>
    http.get<DiscoverStatus>('/posts/' + id + '/discovery').then((r) => r.data),
  enroll: (id: number, revision: number, tags: string[]) =>
    http
      .put<DiscoverStatus>('/posts/' + id + '/discovery', { revision, tags, confirmed: true })
      .then((r) => r.data),
  withdraw: (id: number) => http.delete('/posts/' + id + '/discovery'),
  posts: (params: DiscoveryQuery) =>
    http.get<Page<DiscoverPost>>('/discovery/posts', { params }).then((r) => r.data),
  author: (key: string) =>
    http.get<Author>('/discovery/authors/' + encodeURIComponent(key)).then((r) => r.data),
  follow: (key: string, active: boolean) =>
    http.put('/discovery/authors/' + encodeURIComponent(key) + '/follow', { active }),
  blockAuthor: (key: string) =>
    http.post('/discovery/authors/' + encodeURIComponent(key) + '/block'),
  following: () => http.get<Author[]>('/discovery/following').then((r) => r.data),
  activities: (params: DiscoveryQuery) =>
    http.get<Page<PublicActivity>>('/discovery/activities', { params }).then((r) => r.data),
  activity: (key: string) =>
    http
      .get<PublicActivity>('/discovery/activities/' + encodeURIComponent(key))
      .then((r) => r.data),
  createActivity: (data: ActivityInput) =>
    http.post<PublicActivity>('/discovery/activities', data).then((r) => r.data),
  editActivity: (key: string, data: ActivityInput) =>
    http
      .patch<PublicActivity>('/discovery/activities/' + encodeURIComponent(key), data)
      .then((r) => r.data),
  withdrawActivity: (key: string, revision: number) =>
    http.delete('/discovery/activities/' + encodeURIComponent(key), { params: { revision } }),
}

export function parseSocialTags(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,，、]/)
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean),
    ),
  ]
}
