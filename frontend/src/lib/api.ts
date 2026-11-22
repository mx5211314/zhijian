import axios from 'axios'
import { prepareImageUpload } from './image-upload'
import type {
  AuthConfig,
  Circle,
  CirclePhotoPage,
  CreatePost,
  FeedPage,
  Invite,
  InvitePreview,
  Media,
  Member,
  Notification,
  Post,
  PostDetail,
  User,
  AccountSecurity,
  Draft,
  DraftInput,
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
  (error) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      !error.config?.url?.startsWith('/auth/')
    )
      window.dispatchEvent(new Event('between:session-expired'))
    return Promise.reject(error)
  },
)
export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (typeof error.response?.data?.message === 'string') {
      const id = error.response.data.requestId
      return (
        error.response.data.message +
        (error.response.status >= 500 && typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id)
          ? '（请求编号：' + id + '）'
          : '')
      )
    }
    if (error.response?.status === 413) return '照片超过上传限制，请重新选择或压缩后重试。'
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
      return '网络较慢，操作超时了。请稍后重试；已上传的照片不会自动删除。'
    if (!error.response) return '暂时连接不上服务，请检查网络连接，稍后重试。'
  }
  return error instanceof Error ? error.message : '操作没有完成，请稍后重试。'
}
export const api = {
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
  }) => {
    const r = await http.post<{ user: User; circleId?: number }>('/auth/register', data)
    await refreshCsrf()
    return r.data
  },
  logout: async () => {
    await http.post('/auth/logout')
    csrf = undefined
    await refreshCsrf()
  },
  security: () => http.get<AccountSecurity>('/auth/security').then((r) => r.data),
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
  circles: () => http.get<Circle[]>('/circles').then((r) => r.data),
  circle: (id: number) => http.get<Circle>('/circles/' + id).then((r) => r.data),
  circlePhotos: (id: number, cursor?: string, signal?: AbortSignal) =>
    http
      .get<CirclePhotoPage>('/circles/' + id + '/photos', { params: { cursor }, signal })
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
  removeMember: (id: number, userId: number) =>
    http.delete('/circles/' + id + '/members/' + userId),
  setMemberRole: (circleId: number, userId: number, role: 'ADMIN' | 'MEMBER') =>
    http.patch('/circles/' + circleId + '/members/' + userId + '/role', { role }),
  transferOwner: (circleId: number, memberId: number) =>
    http.post('/circles/' + circleId + '/transfer-owner', { memberId }),
  archiveCircle: (id: number) => http.post('/circles/' + id + '/archive'),
  restoreCircle: (id: number) => http.post('/circles/' + id + '/restore'),
  archivedCircles: () => http.get<Circle[]>('/circles/archived').then((r) => r.data),
  invite: (id: number) => http.post<Invite>('/circles/' + id + '/invites').then((r) => r.data),
  revokeInvite: (circleId: number, id: number) =>
    http.delete('/circles/' + circleId + '/invites/' + id),
  invitation: (token: string) =>
    http.get<InvitePreview>('/invitations/' + encodeURIComponent(token)).then((r) => r.data),
  accept: (token: string) =>
    http
      .post<{ circleId: number }>('/invitations/' + encodeURIComponent(token) + '/accept')
      .then((r) => r.data),
  feed: (params: {
    circleId?: number
    kind?: string
    search?: string
    scope?: string
    cursor?: number
    photosOnly?: boolean
  }) => http.get<FeedPage>('/posts', { params }).then((r) => r.data),
  post: (id: number, signal?: AbortSignal) =>
    http.get<PostDetail>('/posts/' + id, { signal }).then((r) => r.data),
  createPost: (data: CreatePost) => http.post<Post>('/posts', data).then((r) => r.data),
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
  draft: (id: number) => http.get<Draft>('/drafts/' + id).then((r) => r.data),
  createDraft: (data: DraftInput) => http.post<Draft>('/drafts', data).then((r) => r.data),
  saveDraft: (id: number, data: DraftInput) =>
    http.put<Draft>('/drafts/' + id, data).then((r) => r.data),
  deleteDraft: (id: number, revision: number) =>
    http.delete('/drafts/' + id, { params: { revision } }),
  publishDraft: (id: number, revision: number) =>
    http.post<Post>('/drafts/' + id + '/publish', { revision }).then((r) => r.data),
  deletePost: (id: number) => http.delete('/posts/' + id),
  comment: (id: number, body: string) =>
    http.post<PostDetail>('/posts/' + id + '/comments', { body }).then((r) => r.data),
  contribute: (id: number, body: string, mediaIds: string[]) =>
    http
      .post<PostDetail>('/posts/' + id + '/contributions', { body, mediaIds })
      .then((r) => r.data),
  deleteComment: (postId: number, id: number) =>
    http.delete('/posts/' + postId + '/comments/' + id),
  editComment: (postId: number, id: number, body: string, revision: number) =>
    http
      .patch<PostDetail>('/posts/' + postId + '/comments/' + id, { body, revision })
      .then((r) => r.data),
  editContribution: (
    postId: number,
    id: number,
    body: string,
    revision: number,
    mediaIds: string[],
  ) =>
    http
      .patch<PostDetail>('/posts/' + postId + '/contributions/' + id, { body, revision, mediaIds })
      .then((r) => r.data),
  deleteContribution: (postId: number, id: number) =>
    http.delete('/posts/' + postId + '/contributions/' + id),
  react: (id: number, active: boolean) =>
    http.put<Post>('/posts/' + id + '/reaction', { active }).then((r) => r.data),
  bookmark: (id: number, active: boolean) =>
    http.put<Post>('/posts/' + id + '/bookmark', { active }).then((r) => r.data),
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
  notifications: () => http.get<Notification[]>('/notifications').then((r) => r.data),
  readNotifications: () => http.put('/notifications/read'),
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
    },
  ) => http.patch<User>('/profile', data).then((r) => r.data),
}
