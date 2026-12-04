import axios from 'axios'
import { accountRestricted } from './account-access'
import { errorMessage } from './error-feedback'
import { captureSupportError } from './support-context'
import { prepareImageUpload } from './image-upload'
import { canRetryRead, waitForReadRetry } from './read-retry'
import type {
  AuthConfig,
  Circle,
  CursorPage,
  CircleMemberManagement,
  NotificationPage,
  CirclePhotoPage,
  CreatePost,
  FeedPage,
  BookmarkFolder,
  HomepagePreferences,
  HomepageRecentPost,
  Invite,
  InvitePreview,
  Media,
  Member,
  MoodJournal,
  MoodJournalInput,
  JournalShareSettings,
  CircleMoodJournal,
  Post,
  PostDetail,
  User,
  VoiceMemo,
  AccountSecurity,
  PreservationStatus,
  PreservationSettings,
  PreservationRecordPage,
  PreservationRecord,
  PreservationCircle,
  PreservationContact,
  PreservationNoticePage,
  EmailSettings,
  EmailCodeRequest,
  MemoryTimelinePage,
  MemoryTimelineMode,
  Draft,
  DraftInput,
  DraftCollaboration,
  EditPost,
  InviteSummary,
  UserBlock,
  ContentReport,
  ModerationItem,
  SafetyPage,
  ReportTargetType,
  ReportReason,
  PublicPost,
  PublicationOptions,
  PublicationStatus,
  CircleActivity,
  ActivityInput,
  ActivityFilter,
  ActivityPage,
  ActivityResponse,
  ActivityParticipants,
  ActivityMemoryTemplate,
  OccasionReminder,
  CircleAnniversary,
  AnniversaryInput,
  OccasionNotice,
  Announcement,
  AnnouncementContent,
  AnnouncementPage,
  AnnouncementSummary,
  AdminAnnouncement,
  AdminAnnouncementPage,
  AdminMailSettings,
  ProfileSummary,
  JoinRequest,
  JoinRequestPage,
  JoinRequestSummary,
  FeedbackCategory,
  FeedbackItem,
  FeedbackPage,
  FeedbackDetail,
  FeedbackMessage,
  FeedbackStatus,
  CircleTodo,
} from '../types'

export const http = axios.create({ baseURL: '/api', withCredentials: true, timeout: 20000 })
let csrf: { token: string; headerName: string } | undefined
let csrfPromise: Promise<void> | undefined
export async function refreshCsrf(): Promise<void> {
  if (!csrfPromise)
    csrfPromise = http
      .get('/auth/csrf')
      .then((r) => {
        csrf = r.data
      })
      .finally(() => {
        csrfPromise = undefined
      })
  return csrfPromise
}
http.interceptors.request.use(async (config) => {
  if (['post', 'put', 'patch', 'delete'].includes(config.method ?? 'get')) {
    if (!csrf) await refreshCsrf()
    if (csrf) config.headers.set(csrf.headerName, csrf.token)
  }
  return config
})
http.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 423 &&
        error.response.data?.code === 'ACCOUNT_PAUSED') {
      const alreadyRestricted = accountRestricted.value
      accountRestricted.value = true
      if (!alreadyRestricted) window.dispatchEvent(new Event('between:account-restricted'))
    }
    if (canRetryRead(error) && axios.isAxiosError(error) && error.config) {
      const config = error.config as typeof error.config & { betweenReadRetries?: number }
      const attempts = config.betweenReadRetries ?? 0
      if (attempts < 2) {
        config.betweenReadRetries = attempts + 1
        await waitForReadRetry(attempts === 0 ? 400 : 1200, config.signal)
        return http.request(config)
      }
    }
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      !error.config?.url?.startsWith('/auth/')
    )
      window.dispatchEvent(new Event('between:session-expired'))
    captureSupportError(error)
    return Promise.reject(error)
  },
)
export { errorMessage } from './error-feedback'
export const api = {
  circleTodos: (circleId?: number, signal?: AbortSignal) =>
    http.get<CircleTodo[]>('/circle-todos', { params: circleId ? { circleId } : {}, signal }).then((r) => r.data),
  voiceMemos: (postId: number, signal?: AbortSignal) =>
    http.get<VoiceMemo[]>('/posts/' + postId + '/voice-memos', { signal }).then((r) => r.data),
  uploadVoiceMemo: (postId: number, file: File, contributionId?: number) => {
    const form = new FormData()
    form.append('file', file)
    if (contributionId != null) form.append('contributionId', String(contributionId))
    return http.post<VoiceMemo>('/posts/' + postId + '/voice-memos', form, { timeout: 120000 }).then((r) => r.data)
  },
  deleteVoiceMemo: (postId: number, memoId: number) =>
    http.delete('/posts/' + postId + '/voice-memos/' + memoId),
  moodJournals: (month: string, signal?: AbortSignal) =>
    http.get<MoodJournal[]>('/mood-journals', { params: { month }, signal }).then((r) => r.data),
  createMoodJournal: (data: MoodJournalInput) => http.post<MoodJournal>('/mood-journals', data).then((r) => r.data),
  editMoodJournal: (id: number, data: MoodJournalInput) => http.put<MoodJournal>('/mood-journals/' + id, data).then((r) => r.data),
  deleteMoodJournal: (id: number) => http.delete('/mood-journals/' + id),
  shareMoodJournal: (id: number, circleId: number, options: Omit<JournalShareSettings, 'circleId'>) =>
    http.put<JournalShareSettings>('/mood-journals/' + id + '/shares/' + circleId, options).then((r) => r.data),
  revokeMoodJournalShare: (id: number, circleId: number) => http.delete('/mood-journals/' + id + '/shares/' + circleId),
  circleMoodJournals: (circleId: number, month: string, signal?: AbortSignal) =>
    http.get<CircleMoodJournal[]>('/circles/' + circleId + '/mood-journals', { params: { month }, signal }).then((r) => r.data),
  homepagePreferences: () => http.get<HomepagePreferences>('/homepage/preferences').then((r) => r.data),
  saveHomepagePreferences: (preferences: HomepagePreferences) => http.put<HomepagePreferences>('/homepage/preferences', preferences).then((r) => r.data),
  homepageRecent: () => http.get<HomepageRecentPost[]>('/homepage/recent').then((r) => r.data),
  recordHomepageRecent: (postId: number) => http.put('/homepage/recent/' + postId),
  feedback: (cursor?: number) =>
    http.get<FeedbackPage>('/feedback', { params: { cursor } }).then((r) => r.data),
  feedbackDetail: (id: number) =>
    http.get<FeedbackDetail>('/feedback/' + id).then((r) => r.data),
  createFeedback: (data: { category: FeedbackCategory; description: string; pagePath: string; browserInfo?: string; errorCode?: string; requestId?: string; screenshotDataUrl?: string }) =>
    http.post<FeedbackItem>('/feedback', data).then((r) => r.data),
  replyToFeedback: (id: number, body: string) =>
    http.post<FeedbackMessage>('/feedback/' + id + '/messages', { body }).then((r) => r.data),
  feedbackScreenshot: (id: number) =>
    http.get<Blob>('/feedback/' + id + '/screenshot', { responseType: 'blob' }).then((r) => r.data),
  managedFeedback: (status = 'all', cursor?: number) =>
    http.get<FeedbackPage>('/admin/feedback', { params: { status, cursor } }).then((r) => r.data),
  updateFeedbackStatus: (id: number, status: FeedbackStatus) =>
    http.patch<FeedbackItem>('/admin/feedback/' + id + '/status', { status }).then((r) => r.data),
  adminCapabilities: () =>
    http.get<{ canManage: boolean }>('/admin/capabilities').then((r) => r.data),
  announcements: (
    params: { kind?: string; order?: string; cursor?: string },
    signal?: AbortSignal,
  ) => http.get<AnnouncementPage>('/announcements', { params, signal }).then((r) => r.data),
  announcement: (id: number, signal?: AbortSignal) =>
    http.get<Announcement>('/announcements/' + id, { signal }).then((r) => r.data),
  announcementSummary: () =>
    http.get<AnnouncementSummary>('/announcements/summary').then((r) => r.data),
  readAnnouncement: (id: number, revision: number) =>
    http
      .put<{ markedIds: number[] }>('/announcements/' + id + '/read', { revision })
      .then((r) => r.data),
  readAnnouncements: (items: { id: number; revision: number }[]) =>
    http.put<{ markedIds: number[] }>('/announcements/read', { items }).then((r) => r.data),
  adminAnnouncements: (status: string, cursor?: number) =>
    http
      .get<AdminAnnouncementPage>('/admin/announcements', { params: { status, cursor } })
      .then((r) => r.data),
  createAnnouncement: (content: AnnouncementContent, requestKey: string) =>
    http
      .post<AdminAnnouncement>('/admin/announcements', { content, requestKey })
      .then((r) => r.data),
  editAnnouncement: (id: number, content: AnnouncementContent, revision: number) =>
    http
      .patch<AdminAnnouncement>('/admin/announcements/' + id, { content, revision })
      .then((r) => r.data),
  publishAnnouncement: (id: number, revision: number) =>
    http
      .post<AdminAnnouncement>('/admin/announcements/' + id + '/publish', { revision })
      .then((r) => r.data),
  withdrawAnnouncement: (id: number, revision: number) =>
    http
      .post<AdminAnnouncement>('/admin/announcements/' + id + '/withdraw', { revision })
      .then((r) => r.data),
  deleteAnnouncementDraft: (id: number, revision: number) =>
    http.delete('/admin/announcements/' + id, { params: { revision } }),
  adminMail: () => http.get<AdminMailSettings>('/admin/mail').then((r) => r.data),
  updateAdminMail: (
    data: Omit<AdminMailSettings, 'configured' | 'canConfigureLocally'> & {
      password: string
      currentPassword: string
    },
  ) => http.put<AdminMailSettings>('/admin/mail', data, { timeout: 30000 }).then((r) => r.data),
  profileSummary: (signal?: AbortSignal) => http.get<ProfileSummary>('/profile/summary', { signal }).then((r) => r.data),
  importAnnouncementHistory: (items: { sourceKey: string; content: AnnouncementContent }[]) =>
    http
      .post<{ imported: number; skipped: number; ids: number[] }>(
        '/admin/announcements/import-history',
        { items },
      )
      .then((r) => r.data),
  activities: (
    circleId: number,
    params: { filter: ActivityFilter; cursor?: string },
    signal?: AbortSignal,
  ) =>
    http
      .get<ActivityPage>('/circles/' + circleId + '/activities', { params, signal })
      .then((r) => r.data),
  activity: (circleId: number, id: number, signal?: AbortSignal) =>
    http
      .get<CircleActivity>('/circles/' + circleId + '/activities/' + id, { signal })
      .then((r) => r.data),
  createActivity: (circleId: number, data: ActivityInput & { requestKey: string }) =>
    http.post<CircleActivity>('/circles/' + circleId + '/activities', data).then((r) => r.data),
  editActivity: (circleId: number, id: number, data: ActivityInput & { revision: number }) =>
    http
      .patch<CircleActivity>('/circles/' + circleId + '/activities/' + id, data)
      .then((r) => r.data),
  cancelActivity: (circleId: number, id: number, revision: number, reason: string) =>
    http
      .post<CircleActivity>('/circles/' + circleId + '/activities/' + id + '/cancel', {
        revision,
        reason,
      })
      .then((r) => r.data),
  completeActivity: (circleId: number, id: number, revision: number) =>
    http
      .post<CircleActivity>('/circles/' + circleId + '/activities/' + id + '/complete', {
        revision,
      })
      .then((r) => r.data),
  respondActivity: (circleId: number, id: number, response: ActivityResponse) =>
    http
      .put<CircleActivity>('/circles/' + circleId + '/activities/' + id + '/response', { response })
      .then((r) => r.data),
  withdrawActivity: (circleId: number, id: number) =>
    http
      .delete<CircleActivity>('/circles/' + circleId + '/activities/' + id + '/response')
      .then((r) => r.data),
  activityParticipants: (
    circleId: number,
    id: number,
    response: ActivityResponse,
    cursor?: number,
    signal?: AbortSignal,
  ) =>
    http
      .get<ActivityParticipants>('/circles/' + circleId + '/activities/' + id + '/responses', {
        params: { response, cursor },
        signal,
      })
      .then((r) => r.data),
  activityMemory: (circleId: number, id: number) =>
    http
      .get<ActivityMemoryTemplate>(
        '/circles/' + circleId + '/activities/' + id + '/memory-template',
      )
      .then((r) => r.data),
  occasionReminder: (circleId: number, kind: 'activities' | 'anniversaries', id: number, data: OccasionReminder) =>
    http.put<OccasionReminder>(`/circles/${circleId}/${kind}/${id}/reminder`, data).then(r => r.data),
  occasionCalendar: (circleId: number, kind: 'activities' | 'anniversaries', id: number) =>
    http.get<Blob>(`/circles/${circleId}/${kind}/${id}/calendar`, { responseType: 'blob' }).then(r => r.data),
  anniversaries: (circleId: number, signal?: AbortSignal) =>
    http.get<CircleAnniversary[]>(`/circles/${circleId}/anniversaries`, { signal }).then(r => r.data),
  anniversary: (circleId: number, id: number) =>
    http.get<CircleAnniversary>(`/circles/${circleId}/anniversaries/${id}`).then(r => r.data),
  createAnniversary: (circleId: number, data: AnniversaryInput & { requestKey: string }) =>
    http.post<CircleAnniversary>(`/circles/${circleId}/anniversaries`, data).then(r => r.data),
  editAnniversary: (circleId: number, id: number, data: AnniversaryInput & { revision: number }) =>
    http.patch<CircleAnniversary>(`/circles/${circleId}/anniversaries/${id}`, data).then(r => r.data),
  deleteAnniversary: (circleId: number, id: number, revision: number) =>
    http.delete(`/circles/${circleId}/anniversaries/${id}`, { params: { revision } }),
  anniversaryMemories: (circleId: number, id: number, cursor?: number, signal?: AbortSignal) =>
    http.get<{ items: Post[]; nextCursor?: number | null }>(`/circles/${circleId}/anniversaries/${id}/memories`, { params: { cursor }, signal }).then(r => r.data),
  occasionNotices: () => http.get<OccasionNotice[]>('/occasion-notices').then(r => r.data),
  readOccasionNotices: (ids: number[]) => http.put('/occasion-notices/read', { ids }),
  memoryTimeline: (params: {
    mode: MemoryTimelineMode
    circleId?: number
    year?: number
    search?: string
    cursor?: string
  }) => http.get<MemoryTimelinePage>('/memories', { params }).then((response) => response.data),
  config: () => http.get<AuthConfig>('/auth/config').then((r) => r.data),
  me: () => http.get<User>('/auth/me').then((r) => r.data),
  login: async (username: string, password: string) => {
    const { data } = await http.post<User>('/auth/login', { username, password })
    await refreshCsrf()
    return data
  },
  register: async (data: {
    username: string
    password: string
    confirmPassword: string
    displayName: string
    invitation?: string
    joinMessage?: string
  }) => {
    const r = await http.post<{ user: User; circleId?: number; joinRequestId?: number }>(
      '/auth/register',
      data,
    )
    await refreshCsrf()
    return r.data
  },
  logout: async () => {
    await refreshCsrf()
    try {
      await http.post('/auth/logout')
    } catch (cause) {
      // 退出的响应丢失时，只读确认会话已失效；绝不自动重放写入。
      try {
        await http.get('/auth/me')
      } catch (check) {
        if (axios.isAxiosError(check) && check.response?.status === 401) {
          csrf = undefined
          return
        }
      }
      throw cause
    }
    csrf = undefined
    // 服务端退出已经完成；不能因退出后的无关 CSRF 读取失败保留登录身份。
  },
  security: () => http.get<AccountSecurity>('/auth/security').then((r) => r.data),
  preservationStatus: () => http.get<PreservationStatus>('/preservation/status').then((r) => r.data),
  preservationSettings: () => http.get<PreservationSettings>('/preservation/settings').then((r) => r.data),
  updatePreservationSettings: (data: Omit<PreservationSettings, 'state' | 'lastActiveAt' | 'retentionEnabledAt' | 'deleteAfter' | 'mailAvailable' | 'emailVerified'>) =>
    http.put<PreservationSettings>('/preservation/settings', data).then((r) => r.data),
  preservationRecords: (filter: 'all' | 'saved' = 'all', cursor?: number) =>
    http.get<PreservationRecordPage>('/preservation/records', { params: { filter, cursor } }).then((r) => r.data),
  savePreservationRecord: (id: number, saved: boolean) =>
    http.put<PreservationRecord>('/preservation/records/' + id, { saved }).then((r) => r.data),
  preservationCircles: () => http.get<PreservationCircle[]>('/preservation/circles').then((r) => r.data),
  preservationContacts: () => http.get<PreservationContact[]>('/preservation/contacts').then((r) => r.data),
  preservationContactRequests: () => http.get<PreservationContact[]>('/preservation/contact-requests').then((r) => r.data),
  addPreservationContact: (username: string) => http.post<PreservationContact[]>('/preservation/contacts', { username }).then((r) => r.data),
  decidePreservationContact: (id: number, accepted: boolean) =>
    http.put<PreservationContact[]>('/preservation/contact-requests/' + id, { accepted }).then((r) => r.data),
  removePreservationContact: (id: number) => http.delete('/preservation/contacts/' + id),
  preservationNotices: (cursor?: number) => http.get<PreservationNoticePage>('/preservation/notices', { params: { cursor } }).then((r) => r.data),
  readPreservationNotices: (throughId: number) => http.post('/preservation/notices/read', { throughId }),
  exportPreservationAccount: async (currentPassword: string) => {
    const response = await http.post<Blob>('/preservation/export', { currentPassword }, { responseType: 'blob', timeout: 120000 })
    return { blob: response.data, receipt: response.headers['x-preservation-export-receipt'] as string | undefined }
  },
  pausePreservationAccount: (currentPassword: string) =>
    http.post<PreservationStatus>('/preservation/pause', { currentPassword, confirmed: true }).then((r) => r.data),
  resumePreservationAccount: (currentPassword: string) =>
    http.post<PreservationStatus>('/preservation/resume', { currentPassword, confirmed: true }).then((r) => r.data),
  requestPreservationDeletion: (data: { currentPassword: string; username: string; exportReceipt: string; savedExport: true }) =>
    http.post<PreservationStatus>('/preservation/deletion', { ...data, confirmed: true }).then((r) => r.data),
  cancelPreservationDeletion: (currentPassword: string) =>
    http.post<PreservationStatus>('/preservation/deletion/cancel', { currentPassword, confirmed: true }).then((r) => r.data),
  emailSettings: () => http.get<EmailSettings>('/auth/email').then((r) => r.data),
  emailRecoveryConfig: () =>
    http.get<{ enabled: boolean }>('/auth/email-recovery/config').then((r) => r.data),
  requestEmailBinding: (email: string, currentPassword: string) =>
    http.post<EmailCodeRequest>('/auth/email/code', { email, currentPassword }).then((r) => r.data),
  verifyEmailBinding: (challengeId: string, code: string, currentPassword: string) =>
    http
      .post<EmailSettings>('/auth/email/verify', { challengeId, code, currentPassword })
      .then((r) => r.data),
  unbindEmail: (currentPassword: string) =>
    http.delete<EmailSettings>('/auth/email', { data: { currentPassword } }).then((r) => r.data),
  requestEmailRecovery: (username: string, email: string) =>
    http
      .post<EmailCodeRequest>('/auth/email-recovery/code', { username, email })
      .then((r) => r.data),
  resetPasswordByEmail: (data: {
    challengeId: string
    code: string
    newPassword: string
    confirmPassword: string
  }) => http.post('/auth/email-recovery/reset', data),
  changePassword: (data: {
    currentPassword: string
    newPassword: string
    confirmPassword: string
  }) => http.post('/auth/password', data),
  recoveryCodes: (currentPassword: string) =>
    http
      .post<{ codes: string[] }>('/auth/recovery-codes', { currentPassword })
      .then((r) => r.data.codes),
  recover: (data: {
    username: string
    recoveryCode: string
    newPassword: string
    confirmPassword: string
  }) => http.post('/auth/recover', data),
  logoutAll: (currentPassword: string) => http.post('/auth/logout-all', { currentPassword }),
  circlesPage: (cursor?: string, signal?: AbortSignal) =>
    http.get<CursorPage<Circle, string>>('/circles/page', { params: { cursor }, signal }).then((r) => r.data),
  circles: async (signal?: AbortSignal) => {
    const items: Circle[] = []
    let cursor: string | undefined
    do {
      const page: CursorPage<Circle, string> = await api.circlesPage(cursor, signal)
      items.push(...page.items)
      const next = page.nextCursor ?? undefined
      if (next === cursor) break
      cursor = next
    } while (cursor && !signal?.aborted)
    return [...new Map(items.map((item) => [item.id, item])).values()]
  },
  circle: (id: number, signal?: AbortSignal) => http.get<Circle>('/circles/' + id, { signal }).then((r) => r.data),
  circlePhotos: (
    id: number,
    cursor?: string,
    signal?: AbortSignal,
    filters?: { month?: string; search?: string },
  ) =>
    http
      .get<CirclePhotoPage>('/circles/' + id + '/photos', {
        params: { cursor, ...filters },
        signal,
      })
      .then((r) => r.data),
  createCircle: (data: {
    name: string
    description: string
    coverKey: string
    appearance?: import('../types').CircleAppearance
  }) => http.post<Circle>('/circles', data).then((r) => r.data),
  updateCircle: (
    id: number,
    data: {
      name: string
      description: string
      coverKey: string
      appearance?: import('../types').CircleAppearance
    },
  ) => http.patch<Circle>('/circles/' + id, data).then((r) => r.data),
  circleAnnouncement: (id: number, text: string) =>
    http.patch<Circle>('/circles/' + id + '/announcement', { text }).then((r) => r.data),
  invitations: (id: number) =>
    http.get<InviteSummary[]>('/circles/' + id + '/invites').then((r) => r.data),
  members: (id: number) => http.get<Member[]>('/circles/' + id + '/members').then((r) => r.data),
  memberManagement: (id: number) =>
    http.get<CircleMemberManagement>('/circles/' + id + '/members/management').then((r) => r.data),
  removeMember: (id: number, userId: number, reason: string) =>
    http.delete('/circles/' + id + '/members/' + userId, { data: { reason } }),
  setMemberRole: (circleId: number, userId: number, role: 'ADMIN' | 'MEMBER', reason: string) =>
    http.patch('/circles/' + circleId + '/members/' + userId + '/role', { role, reason }),
  transferOwner: (circleId: number, memberId: number, reason: string) =>
    http.post('/circles/' + circleId + '/transfer-owner', { memberId, reason }),
  archiveCircle: (id: number) => http.post('/circles/' + id + '/archive'),
  restoreCircle: (id: number) => http.post('/circles/' + id + '/restore'),
  archivedCirclesPage: (cursor?: string, signal?: AbortSignal) =>
    http.get<CursorPage<Circle, string>>('/circles/archived/page', { params: { cursor }, signal }).then((r) => r.data),
  archivedCircles: async (signal?: AbortSignal) => {
    const items: Circle[] = []
    let cursor: string | undefined
    do {
      const page = await api.archivedCirclesPage(cursor, signal)
      items.push(...page.items)
      const next = page.nextCursor ?? undefined
      if (next === cursor) break
      cursor = next
    } while (cursor && items.length < 50 && !signal?.aborted)
    return [...new Map(items.slice(0, 50).map((item) => [item.id, item])).values()]
  },
  invite: (id: number) => http.post<Invite>('/circles/' + id + '/invites').then((r) => r.data),
  revokeInvite: (circleId: number, id: number) =>
    http.delete('/circles/' + circleId + '/invites/' + id),
  invitation: (token: string) =>
    http.get<InvitePreview>('/invitations/' + encodeURIComponent(token)).then((r) => r.data),
  accept: (token: string, message?: string) =>
    http
      .post<JoinRequest>(
        '/invitations/' + encodeURIComponent(token) + '/accept',
        message === undefined ? undefined : { message },
      )
      .then((r) => r.data),
  joinRequests: (cursor?: number) =>
    http.get<JoinRequestPage>('/join-requests', { params: { cursor } }).then((r) => r.data),
  joinRequest: (id: number) => http.get<JoinRequest>('/join-requests/' + id).then((r) => r.data),
  joinSummary: () => http.get<JoinRequestSummary>('/join-requests/summary').then((r) => r.data),
  withdrawJoin: (id: number) =>
    http.post<JoinRequest>('/join-requests/' + id + '/withdraw').then((r) => r.data),
  readJoin: (id: number) => http.put('/join-requests/' + id + '/read'),
  circleJoinRequests: (circleId: number, status: 'PENDING' | 'HISTORY', cursor?: number) =>
    http
      .get<JoinRequestPage>('/circles/' + circleId + '/join-requests', {
        params: { status, cursor },
      })
      .then((r) => r.data),
  decideJoin: (circleId: number, id: number, decision: 'APPROVE' | 'REJECT', note: string) =>
    http
      .post<JoinRequest>('/circles/' + circleId + '/join-requests/' + id + '/decision', {
        decision,
        note,
      })
      .then((r) => r.data),
  circleJoinRequest: (circleId: number, id: number) =>
    http.get<JoinRequest>('/circles/' + circleId + '/join-requests/' + id).then((r) => r.data),
  feed: (params: {
    circleId?: number
    kind?: string
    search?: string
    scope?: string
    cursor?: number
    photosOnly?: boolean
    authorId?: number
    fromDate?: string
    toDate?: string
    folderId?: number
    sort?: string
    sortCursor?: string
  }, signal?: AbortSignal) => http.get<FeedPage>('/posts', { params, signal }).then((r) => r.data),
  postAuthors: (circleId?: number) =>
    http.get<{ id: number; displayName: string }[]>('/posts/authors', { params: { circleId } }).then((r) => r.data),
  bookmarkFolders: () => http.get<BookmarkFolder[]>('/bookmark-folders').then((r) => r.data),
  createBookmarkFolder: (name: string) => http.post<BookmarkFolder>('/bookmark-folders', { name }).then((r) => r.data),
  renameBookmarkFolder: (id: number, name: string) => http.patch<BookmarkFolder>('/bookmark-folders/' + id, { name }).then((r) => r.data),
  deleteBookmarkFolder: (id: number) => http.delete('/bookmark-folders/' + id),
  moveBookmark: (id: number, folderId: number | null) => http.put<Post>('/posts/' + id + '/bookmark-folder', { folderId }).then((r) => r.data),
  post: (id: number, signal?: AbortSignal) =>
    http.get<PostDetail>('/posts/' + id, { signal }).then((r) => r.data),
  createPost: (data: CreatePost, requestKey?: string) => http.post<Post>('/posts', data, { headers: requestKey ? { 'Idempotency-Key': requestKey } : undefined }).then((r) => r.data),
  publication: (id: number) =>
    http.get<PublicationStatus>('/posts/' + id + '/publication').then((r) => r.data),
  publishPublic: (id: number, revision: number, options: PublicationOptions) =>
    http
      .post<PublicationStatus>('/posts/' + id + '/publish-public', {
        revision,
        confirmed: true,
        ...options,
      })
      .then((r) => r.data),
  revokePublication: (id: number) => http.delete('/posts/' + id + '/publication'),
  publicPost: (token: string, signal?: AbortSignal) =>
    http
      .get<PublicPost>('/public/posts/' + encodeURIComponent(token), { signal })
      .then((r) => r.data),
  reportPublic: (token: string, reason: ReportReason, details: string) =>
    http
      .post<ContentReport>('/public/posts/' + encodeURIComponent(token) + '/reports', {
        reason,
        details,
      })
      .then((r) => r.data),
  editPost: (id: number, data: EditPost) =>
    http.patch<Post>('/posts/' + id, data).then((r) => r.data),
  drafts: () => http.get<Draft[]>('/drafts').then((r) => r.data),
  draftCollaborations: () => http.get<DraftCollaboration[]>('/drafts/collaboration').then((r) => r.data),
  draftCollaboration: (id: number) => http.get<DraftCollaboration>('/drafts/collaboration/' + id).then((r) => r.data),
  createDraftCollaboration: (draftId: number, collaboratorIds: number[]) =>
    http.post<DraftCollaboration>('/drafts/collaboration/from/' + draftId, { collaboratorIds }).then((r) => r.data),
  addCollaborationSection: (id: number, title: string) =>
    http.post<DraftCollaboration>('/drafts/collaboration/' + id + '/sections', { title }).then((r) => r.data),
  claimCollaborationSection: (id: number, sectionId: number) =>
    http.put<DraftCollaboration>('/drafts/collaboration/' + id + '/sections/' + sectionId + '/claim').then((r) => r.data),
  saveCollaborationSection: (id: number, sectionId: number, revision: number, body: string) =>
    http.put<DraftCollaboration>('/drafts/collaboration/' + id + '/sections/' + sectionId, { revision, body }).then((r) => r.data),
  suggestCollaborationSection: (id: number, sectionId: number, proposedBody: string, note: string) =>
    http.post<DraftCollaboration>('/drafts/collaboration/' + id + '/sections/' + sectionId + '/suggestions', { proposedBody, note }).then((r) => r.data),
  decideCollaborationSuggestion: (id: number, suggestionId: number, revision: number, accept: boolean) =>
    http.post<DraftCollaboration>('/drafts/collaboration/' + id + '/suggestions/' + suggestionId + '/decision', { revision, accept }).then((r) => r.data),
  publishDraftCollaboration: (id: number, draftRevision: number, previewRevision: string, requestKey?: string) =>
    http.post<Post>('/drafts/collaboration/' + id + '/publish', { draftRevision, previewRevision }, {
      headers: { 'Idempotency-Key': requestKey ?? 'collab-' + id + '-' + previewRevision },
    }).then((r) => r.data),
  draft: (id: number) => http.get<Draft>('/drafts/' + id).then((r) => r.data),
  createDraft: (data: DraftInput, requestKey?: string) => http.post<Draft>('/drafts', data, { headers: requestKey ? { 'Idempotency-Key': requestKey } : undefined }).then((r) => r.data),
  saveDraft: (id: number, data: DraftInput) =>
    http.put<Draft>('/drafts/' + id, data).then((r) => r.data),
  deleteDraft: (id: number, revision: number) =>
    http.delete('/drafts/' + id, { params: { revision } }),
  publishDraft: (id: number, revision: number, requestKey?: string) =>
    http.post<Post>('/drafts/' + id + '/publish', { revision }, { headers: { 'Idempotency-Key': requestKey ?? 'draft-publish-' + id + '-v' + revision } }).then((r) => r.data),
  deletePost: (id: number) => http.delete<import('./record-protection').DeletionReceipt>('/posts/' + id).then((r) => r.data),
  comment: (id: number, body: string, replyToCommentId?: number, mentionUserIds?: number[]) =>
    http.post<PostDetail>('/posts/' + id + '/comments', { body, replyToCommentId, mentionUserIds }).then((r) => r.data),
  contribute: (id: number, body: string, mediaIds: string[], mentionUserIds?: number[], mediaCaptions?: Record<string, string>) =>
    http
      .post<PostDetail>('/posts/' + id + '/contributions', { body, mediaIds, mentionUserIds, mediaCaptions })
      .then((r) => r.data),
  deleteComment: (postId: number, id: number) =>
    http.delete('/posts/' + postId + '/comments/' + id),
  editComment: (postId: number, id: number, body: string, revision: number, mentionUserIds?: number[]) =>
    http
      .patch<PostDetail>('/posts/' + postId + '/comments/' + id, { body, revision, mentionUserIds })
      .then((r) => r.data),
  editContribution: (
    postId: number,
    id: number,
    body: string,
    revision: number,
    mediaIds: string[],
    mentionUserIds?: number[],
    mediaCaptions?: Record<string, string>,
  ) =>
    http
      .patch<PostDetail>('/posts/' + postId + '/contributions/' + id, { body, revision, mediaIds, mentionUserIds, mediaCaptions })
      .then((r) => r.data),
  deleteContribution: (postId: number, id: number) =>
    http.delete<import('./record-protection').DeletionReceipt>('/posts/' + postId + '/contributions/' + id).then((r) => r.data),
  react: (id: number, active: boolean) =>
    http.put<Post>('/posts/' + id + '/reaction', { active }).then((r) => r.data),
  bookmark: (id: number, active: boolean) =>
    http.put<Post>('/posts/' + id + '/bookmark', { active }).then((r) => r.data),
  restoreBookmark: (id: number, folderId?: number | null) =>
    http.post<Post>('/posts/' + id + '/bookmark/restore', { folderId: folderId ?? null }).then((r) => r.data),
  upload: async (file: File) => {
    try {
      const prepared = await prepareImageUpload(file)
      const data = new FormData()
      data.append('file', prepared)
      return await http.post<Media>('/media', data, { timeout: 120000 }).then((r) => r.data)
    } catch (cause) {
      throw new Error('「' + file.name + '」：' + errorMessage(cause))
    }
  },
  notificationsPage: (cursor?: number, signal?: AbortSignal) =>
    http.get<NotificationPage>('/notifications/page', { params: { cursor }, signal }).then((r) => r.data),
  notifications: (signal?: AbortSignal) => api.notificationsPage(undefined, signal).then((page) => page.items),
  notification: (id: number, signal?: AbortSignal) =>
    http.get<NotificationPage['items'][number]>('/notifications/' + id, { signal }).then((r) => r.data),
  readNotifications: (ids?: number[]) => http.put('/notifications/read', ids ? { ids } : undefined),
  readNotification: (id: number, signal?: AbortSignal) => http.put('/notifications/' + id + '/read', undefined, { signal }),
  blocks: () => http.get<UserBlock[]>('/blocks').then((r) => r.data),
  block: (userId: number) => http.post('/blocks/' + userId),
  unblock: (userId: number) => http.delete('/blocks/' + userId),
  reports: (cursor?: number) =>
    http.get<SafetyPage<ContentReport>>('/reports', { params: { cursor } }).then((r) => r.data),
  report: (targetType: ReportTargetType, targetId: number, reason: ReportReason, details: string) =>
    http
      .post<ContentReport>('/reports', { targetType, targetId, reason, details })
      .then((r) => r.data),
  moderationCapabilities: () =>
    http.get<{ canReview: boolean }>('/moderation/capabilities').then((r) => r.data),
  moderationReports: (cursor?: number) =>
    http
      .get<SafetyPage<ModerationItem>>('/moderation/reports', { params: { cursor } })
      .then((r) => r.data),
  decideReport: (id: number, action: 'HIDE' | 'DISMISS', note: string, targetRevision?: number) =>
    http
      .post<ContentReport>('/moderation/reports/' + id + '/decision', {
        action,
        note,
        targetRevision,
      })
      .then((r) => r.data),
  updateProfile: (
    data: Pick<User, 'displayName' | 'bio' | 'avatarColor'> & {
      avatar?: { mediaId: string | null }
      cover?: { mediaId: string | null; position: number }
    },
  ) => http.patch<User>('/profile', data).then((r) => r.data),
}
