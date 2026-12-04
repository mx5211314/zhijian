export type AvatarColor = 'sage' | 'peach' | 'blue' | 'lavender' | 'sand'
export type PostKind = 'NOTE' | 'MEMORY'
export type Visibility = 'SELF' | 'CIRCLE'
export type FeedbackCategory = 'DISPLAY_ISSUE' | 'UPLOAD_FAILURE' | 'PERMISSION_ISSUE' | 'OPERATION_FAILURE' | 'FEATURE_SUGGESTION'
export type FeedbackStatus = 'PENDING' | 'PROCESSING' | 'RESOLVED'
export interface FeedbackItem {
  id: number
  userId: number
  category: FeedbackCategory
  description: string
  pagePath: string
  browserInfo?: string
  errorCode?: string
  requestId?: string
  hasScreenshot: boolean
  status: FeedbackStatus
  createdAt: string
  updatedAt: string
}
export interface FeedbackMessage {
  id: number
  authorRole: 'USER' | 'ADMIN'
  displayName: string
  body: string
  createdAt: string
}
export interface FeedbackPage {
  items: FeedbackItem[]
  nextCursor?: number | null
}
export interface FeedbackDetail {
  feedback: FeedbackItem
  messages: FeedbackMessage[]
}
export interface User {
  id: number
  username: string
  displayName: string
  bio: string
  avatarColor: AvatarColor
  avatarMediaId?: string | null
  avatarUrl?: string | null
  profileCoverMediaId?: string | null
  profileCoverUrl?: string | null
  profileCoverPosition?: number
}
export interface EmailSettings {
  enabled: boolean
  bound: boolean
  emailHint?: string
  verifiedAt?: string
}
export interface EmailCodeRequest {
  challengeId: string
  retryAfterSeconds: number
  expiresInSeconds: number
  message: string
}
export type MemoryTimelineMode = 'timeline' | 'on-this-day' | 'undated'
export interface MemoryTimelinePage {
  items: Post[]
  nextCursor?: string
  years: number[]
  undatedCount: number
  today: string
}
export interface Circle {
  pinned?: boolean
  sortOrder?: number
  lastContentAt?: string
  inactivityHint?: boolean
  pendingJoinCount?: number
  id: number
  name: string
  description: string
  coverKey: string
  coverMediaId?: string
  coverPosition: number
  theme: CircleTheme
  ownerId: number
  visibility: 'PRIVATE'
  status: 'ACTIVE' | 'ARCHIVED'
  archivedAt?: string
  myRole?: 'OWNER' | 'ADMIN' | 'MEMBER'
  announcement: string
  memberCount: number
  postCount: number
  members: User[]
}
export type CircleTodoType = 'JOIN_REQUEST' | 'EXPIRING_INVITE' | 'ACTIVITY_RESPONSE' | 'MEMORY_CALL' | 'MEMORY_GAME' | 'MEMORY_COLLABORATION' | 'CONTENT_REPORT' | 'SITE_FEEDBACK'
export interface CircleTodo {
  key: string
  type: CircleTodoType
  circleId: number | null
  circleName: string | null
  title: string
  description: string
  href: string
  dueAt: string | null
}
export type HomepageKind = 'ALL' | 'NOTE' | 'MEMORY' | 'PHOTOS'
export type HomepageDensity = 'COMPACT' | 'LARGE'
export interface HomepagePreferences {
  favoriteCircleIds: number[]
  circleId: number | null
  kind: HomepageKind
  density: HomepageDensity
}
export interface HomepageRecentPost {
  postId: number
  title: string
  snippet: string
  circleName?: string
  kind: string
}
export type ActivityResponse = 'GOING' | 'TENTATIVE' | 'DECLINED'
export type ActivityFilter = 'upcoming' | 'past' | 'cancelled'
export type ActivityPhase = 'UPCOMING' | 'ONGOING' | 'FINISHED' | 'CANCELLED'
export interface CircleActivity {
  id: number
  circleId: number
  creator: User
  title: string
  description: string
  startsAt: string
  endsAt: string
  location: string
  status: 'PLANNED' | 'COMPLETED' | 'CANCELLED'
  phase: ActivityPhase
  revision: number
  cancelReason: string
  myResponse?: ActivityResponse | null
  goingCount: number
  tentativeCount: number
  declinedCount: number
  canEdit: boolean
  canCancel: boolean
  canComplete: boolean
  canRespond: boolean
  canWriteMemory: boolean
  registrationDeadline?: string | null
  registrationClosed?: boolean
  canWithdraw?: boolean
  reminder?: OccasionReminder
}
export interface ActivityInput {
  title: string
  description: string
  startsAt: string
  endsAt: string
  location: string
  registrationDeadline?: string | null
}
export interface OccasionReminder {
  enabled: boolean
  minutesBefore: number
}
export interface CircleAnniversary {
  id: number
  circleId: number
  creator: User
  title: string
  description: string
  occurredOn: string
  nextDate: string
  daysUntil: number
  years: number
  revision: number
  canManage: boolean
  reminder: OccasionReminder
}
export interface AnniversaryInput {
  title: string
  description: string
  occurredOn: string
}
export interface OccasionNotice {
  id: number
  circleId: number
  activityId?: number | null
  anniversaryId?: number | null
  title: string
  body: string
  kind: 'ACTIVITY_CHANGED' | 'ACTIVITY_CANCELLED' | 'ACTIVITY_REMINDER' | 'ANNIVERSARY_REMINDER' | 'ACTIVITY_RSVP'
  read: boolean
  createdAt: string
}
export interface ActivityPage {
  items: CircleActivity[]
  nextCursor?: string | null
  now: string
}
export interface ActivityParticipant {
  user: User
  response: ActivityResponse
}
export interface ActivityParticipants {
  items: ActivityParticipant[]
  nextCursor?: number | null
}
export interface ActivityMemoryTemplate {
  circleId: number
  title: string
  occurredOn: string
  location: string
}
export interface Media {
  id: string
  url: string
  width: number
  height: number
  caption?: string
}
export interface BookmarkFolder {
  id: number
  name: string
  createdAt: string
}
export interface ContentFilters {
  circleId?: number
  authorId?: number
  fromDate?: string
  toDate?: string
  kind?: PostKind
  photosOnly?: boolean
  participated?: boolean
}
export type CircleTheme = 'forest' | 'sea' | 'sunset' | 'dusk'
export interface CircleAppearance {
  mediaId?: string
  position: number
  theme: CircleTheme
}
export interface PhotoRef {
  id: string
  postId: number
}
export interface StoryPhoto extends Media, PhotoRef {
  postTitle: string
  contributionId?: number
  uploader: Pick<User, 'id' | 'displayName'>
}
export interface CirclePhoto extends StoryPhoto {
  createdAt: string
  occurredOn?: string | null
}
export interface CirclePhotoPage {
  items: CirclePhoto[]
  nextCursor?: string
}
export interface Post {
  mentions?: Mention[]
  pinPosition?: number | null
  canPin?: boolean
  id: number
  author: User
  circleId?: number
  circleName: string
  kind: PostKind
  visibility: Visibility
  title: string
  body: string
  occurredOn?: string
  timeLabel: string
  location: string
  linkUrl: string
  createdAt: string
  updatedAt: string
  revision: number
  images: Media[]
  reactionCount: number
  commentCount: number
  contributionCount: number
  reacted: boolean
  bookmarked: boolean
  bookmarkFolderId?: number | null
  canDelete: boolean
  canEdit: boolean
  canInteract: boolean
}
export interface Comment {
  mentions?: Mention[]
  replyToCommentId?: number | null
  threadRootId?: number | null
  replyToAuthor?: Mention | null
  id: number
  author: User
  body: string
  createdAt: string
  canDelete: boolean
  canEdit: boolean
  revision: number
  updatedAt?: string
}
export interface Contribution extends Comment {
  images: Media[]
}
export interface VoiceMemo {
  id: number
  contributionId?: number | null
  author: Pick<User, 'id' | 'displayName' | 'avatarColor'>
  contentType: string
  fileSize: number
  createdAt: string
  audioUrl: string
  canDelete: boolean
}
export interface PostDetail {
  post: Post
  comments: Comment[]
  contributions: Contribution[]
}
/** 访客投影刻意不复用含账号、圈子和互动数据的 Post。 */
export interface PublicPost {
  author: Pick<User, 'displayName' | 'avatarColor'>
  title: string
  body: string
  occurredOn?: string
  timeLabel: string
  location: string
  linkUrl: string
  createdAt: string
  images: Media[]
  canReport: boolean
}
export interface PublicationOptions {
  includeTime: boolean
  includeLocation: boolean
  includeLink: boolean
}
export interface PublicationStatus {
  eligible: boolean
  reason: string
  revision: number
  active: boolean
  path?: string
  options: PublicationOptions
  preview?: PublicPost
}
export interface FeedPage {
  items: Post[]
  nextCursor?: number
  nextSortCursor?: string | null
}
export interface CursorPage<T, Cursor = number> {
  items: T[]
  nextCursor?: Cursor | null
}
export interface NotificationPage extends CursorPage<Notification> {
  unreadCount: number
}
export type JournalMood = 'HAPPY' | 'CALM' | 'GRATEFUL' | 'EXCITED' | 'TIRED' | 'ANXIOUS' | 'SAD' | 'ANGRY' | 'LONELY' | 'CONFUSED'
export interface JournalShareSettings { circleId: number; includeReason: boolean; includeActivity: boolean; includeSong: boolean; includeBook: boolean }
export interface MoodJournal {
  id: number; entryDate: string; mood: JournalMood; reason: string; activity: string; song: string; book: string
  storyPostId?: number; storyTitle?: string; revision: number; createdAt: string; updatedAt: string; shares: JournalShareSettings[]
}
export interface MoodJournalInput {
  entryDate: string; mood: JournalMood; reason: string; activity: string; song: string; book: string
  storyPostId?: number | null; revision: number
}
export interface CircleMoodJournal {
  entryDate: string; mood: JournalMood; reason: string; activity: string; song: string; book: string; authorName: string
}
export interface Notification {
  targetType?: 'POST' | 'COMMENT' | 'CONTRIBUTION'
  activityId?: number | null
  id: number
  actor: User
  postId: number
  postTitle: string
  kind: 'COMMENT' | 'CONTRIBUTION' | 'MENTION' | 'REPLY'
  body: string
  read: boolean
  createdAt: string
}
export type AnnouncementKind = 'UPDATE' | 'NOTICE'
export interface AnnouncementContent {
  helpArticleId?: number | null
  title: string
  summary: string
  body: string
  kind: AnnouncementKind
  occurredOn: string
  historical: boolean
}
export interface Announcement extends AnnouncementContent {
  requiresAttention?: boolean
  helpArticle?: { id: number; slug: string; title: string } | null
  id: number
  publishedAt: string
  updatedAt: string
  revision: number
  read: boolean
}
export interface AdminAnnouncement extends AnnouncementContent {
  id: number
  status: 'DRAFT' | 'PUBLISHED' | 'WITHDRAWN'
  publishedAt?: string
  updatedAt: string
  revision: number
  sourceKey?: string
}
export interface AnnouncementPage {
  items: Announcement[]
  nextCursor?: string | null
}
export interface AdminAnnouncementPage {
  items: AdminAnnouncement[]
  nextCursor?: number | null
}
export interface AnnouncementSummary {
  unreadCount: number
  items: Announcement[]
}
export interface AdminMailSettings {
  enabled: boolean
  configured: boolean
  host: string
  port: number
  username: string
  from: string
  security: 'TLS' | 'STARTTLS'
  canConfigureLocally: boolean
}
export interface ProfileSummary {
  total: number
  memories: number
  privateCount: number
}
export interface CreatePost {
  mentionUserIds?: number[]
  kind: PostKind
  visibility: Visibility
  circleId?: number
  title: string
  body: string
  occurredOn?: string
  timeLabel: string
  location: string
  linkUrl: string
  mediaIds: string[]
  mediaCaptions?: Record<string, string>
}
export type EditPost = Omit<CreatePost, 'kind' | 'visibility' | 'circleId'> & { revision: number }
export interface Draft extends Omit<CreatePost, 'mediaIds'> {
  mentions?: Mention[]
  localDraftId?: string
  id: number
  revision: number
  circleName: string
  images: Media[]
  createdAt: string
  updatedAt: string
  canPublish: boolean
}
export type DraftInput = CreatePost & { revision: number }
export interface DraftCollaborationSection {
  id: number
  title: string
  body: string
  claimantId?: number | null
  claimantName?: string | null
  status: 'OPEN' | 'CLAIMED' | 'COMPLETED'
  revision: number
}
export interface DraftCollaborationSuggestion {
  id: number
  sectionId: number
  author: User | null
  proposedBody: string
  note: string
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED'
  revision: number
  createdAt: string
}
export interface DraftCollaboration {
  id: number
  draftId: number
  draftRevision: number
  previewRevision: string
  draftTitle: string
  circleId: number
  circleName: string
  author: User
  collaborators: User[]
  sections: DraftCollaborationSection[]
  suggestions: DraftCollaborationSuggestion[]
  previewBody: string
  imageCount: number
  pendingSuggestionCount: number
  canPublish: boolean
  updatedAt: string
}
export interface InviteSummary {
  requestId?: number | null
  requestStatus?: JoinRequestStatus | null
  id: number
  createdBy: number
  creatorName: string
  expiresAt: string
  maxUses: number
  useCount: number
  revoked: boolean
  usedBy?: number | null
  usedByName?: string | null
}
export interface Member {
  user: User
  role: 'OWNER' | 'ADMIN' | 'MEMBER'
  joinedAt: string
}
export interface CircleMemberManagement {
  members: Member[]
  pendingRequests: JoinRequest[]
  pendingCount: number
  pendingNextCursor?: number | null
}
export interface Invite {
  id: number
  token: string
  expiresAt: string
  circleName: string
  maxUses: 1
}
export interface InvitePreview {
  requestId?: number
  requestStatus?: JoinRequestStatus
  circleName: string
  description: string
  coverKey: string
  expiresAt: string
}
export type JoinRequestStatus =
  'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'CANCELLED' | 'EXPIRED' | 'MEMBER'
export interface JoinRequest {
  id: number | null
  circleId: number
  circleName: string
  applicant: Pick<User, 'id' | 'username' | 'displayName' | 'avatarColor'>
  message: string
  status: JoinRequestStatus
  reviewNote: string
  createdAt: string | null
  resolvedAt: string | null
  expiresAt: string
  currentMember: boolean
  read: boolean
}
export interface JoinRequestPage {
  items: JoinRequest[]
  nextCursor: number | null
}
export interface JoinRequestSummary {
  pendingCount: number
  resultCount: number
  pending: JoinRequest[]
  results: JoinRequest[]
}
export interface AuthConfig {
  demo: boolean
  registrationMode?: 'OPEN' | 'INVITE_ONLY'
  username?: string
  password?: string
}
export interface AccountSecurity {
  username: string
  passwordChangedAt?: string
  recoveryCodesRemaining: number
}

export interface PreservationStatus {
  state: 'ACTIVE' | 'PAUSED' | 'DELETION_PENDING' | 'DELETED'
  lastActiveAt: string
  deleteAfter?: string | null
  revision: number
}
export interface PreservationSettings {
  state: PreservationStatus['state']
  lastActiveAt: string
  remindersEnabled: boolean
  reminderDays: number
  emailReminders: boolean
  notifyContacts: boolean
  retentionDays: number
  retentionEnabledAt?: string | null
  deleteAfter?: string | null
  revision: number
  mailAvailable: boolean
  emailVerified: boolean
}
export interface PreservationRecord {
  id: number
  title: string
  preview: string
  circleName: string
  saved: boolean
  updatedAt: string
}
export interface PreservationRecordPage { items: PreservationRecord[]; nextCursor?: number | null }
export interface PreservationCircle { id: number; name: string; status: string; otherMembers: number }
export interface PreservationContact { id: number; userId: number; displayName: string; status: string; createdAt: string }
export interface PreservationNotice { id: number; kind: string; body: string; read: boolean; createdAt: string }
export interface PreservationNoticePage { items: PreservationNotice[]; nextCursor?: number | null; unreadCount: number }
export type ReportTargetType = 'POST' | 'COMMENT' | 'CONTRIBUTION'
export type ReportReason = 'SPAM' | 'HARASSMENT' | 'PRIVACY' | 'OTHER'
export interface UserBlock {
  userId: number
  displayName: string
  avatarColor: AvatarColor
  createdAt: string
}
export interface ContentReport {
  id: number
  targetType: ReportTargetType
  targetId: number
  reason: ReportReason
  details: string
  status: 'PENDING' | 'ACTIONED' | 'DISMISSED'
  createdAt: string
  reviewedAt?: string
  reviewNote: string
}
export interface SafetyPage<T> {
  items: T[]
  nextCursor?: number
}
export interface ModerationItem {
  report: ContentReport
  circleName: string
  title: string
  body: string
  images: Media[]
  targetRevision?: number
  sourceAvailable: boolean
}

export interface Mention {
  id: number
  displayName: string
}
export interface CirclePoll {
  id: number
  circleId: number
  creator: User
  question: string
  multiple: boolean
  closesAt: string
  allowChange: boolean
  resultsVisibility: 'ALWAYS' | 'AFTER_VOTE' | 'AFTER_CLOSE'
  closed: boolean
  resultsVisible: boolean
  options: { id: number; label: string; voteCount: number | null }[]
  participantCount: number | null
  myOptionIds: number[]
  ballotRevision: number
  canVote: boolean
}
export interface CreatePoll {
  question: string
  options: string[]
  multiple: boolean
  closesAt: string
  allowChange: boolean
  resultsVisibility: CirclePoll['resultsVisibility']
  requestKey: string
}
