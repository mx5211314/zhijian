export type AvatarColor = 'sage' | 'peach' | 'blue' | 'lavender' | 'sand'
export type PostKind = 'NOTE' | 'MEMORY'
export type Visibility = 'SELF' | 'CIRCLE'
export interface User {
  id: number
  username: string
  displayName: string
  bio: string
  avatarColor: AvatarColor
  avatarMediaId?: string | null
  avatarUrl?: string | null
}
export interface Circle {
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
export interface Media {
  id: string
  url: string
  width: number
  height: number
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
}
export interface CirclePhotoPage {
  items: CirclePhoto[]
  nextCursor?: string
}
export interface Post {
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
  canDelete: boolean
  canEdit: boolean
  canInteract: boolean
}
export interface Comment {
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
}
export interface Notification {
  id: number
  actor: User
  postId: number
  postTitle: string
  kind: 'COMMENT' | 'CONTRIBUTION'
  body: string
  read: boolean
  createdAt: string
}
export interface CreatePost {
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
}
export type EditPost = Omit<CreatePost, 'kind' | 'visibility' | 'circleId'> & { revision: number }
export interface Draft extends Omit<CreatePost, 'mediaIds'> {
  id: number
  revision: number
  circleName: string
  images: Media[]
  createdAt: string
  updatedAt: string
  canPublish: boolean
}
export type DraftInput = CreatePost & { revision: number }
export interface InviteSummary {
  id: number
  createdBy: number
  creatorName: string
  expiresAt: string
  maxUses: number
  useCount: number
  revoked: boolean
}
export interface Member {
  user: User
  role: 'OWNER' | 'ADMIN' | 'MEMBER'
}
export interface Invite {
  id: number
  token: string
  expiresAt: string
  circleName: string
}
export interface InvitePreview {
  circleName: string
  description: string
  coverKey: string
  expiresAt: string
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
