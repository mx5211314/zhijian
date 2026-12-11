import { http } from './api'
import type { CirclePhotoPage, FeedPage, Media, Post, User } from '../types'

export type MemoryGameKind = 'PHOTO_GUESS' | 'STORY_MATCH'

export interface MemoryGame {
  id: number
  circleId: number
  creator: User
  title: string
  prompt: string
  kind: MemoryGameKind
  revealAt: string
  status: string
  revision: number
  canEdit: boolean
  canSubmit: boolean
  canReveal: boolean
  itemCount: number
  revealedAt?: string | null
}

export interface MemoryGameItem {
  id: number | string
  position: number
  sourcePostId: number
  media?: Media | null
  clue: string
  target?: string | null
  answer?: string | null
  story?: string | null
  previewPercent: number
}

export interface MemoryGameSubmission {
  id: number | string
  user: User
  answers: string[]
  score?: number | null
  updatedAt: string
  revision: number
}

export interface MemoryGamePage {
  items: MemoryGame[]
  nextCursor: number | string | null
}

export interface MemoryGameDetail {
  game: MemoryGame
  items: MemoryGameItem[]
  mySubmission: MemoryGameSubmission | null
  submissions: MemoryGameSubmission[]
  nextCursor: number | string | null
}

export interface MemoryGameItemInput {
  sourcePostId: number
  mediaId?: string
  clue: string
  target?: string
  answer: string
  story: string
  previewPercent?: number
}

export interface MemoryGameInput {
  title: string
  prompt: string
  kind: MemoryGameKind
  revealAt: string
  items: MemoryGameItemInput[]
}

export interface MemoryGameMaterial {
  id: string
  kind: 'PHOTO' | 'STORY'
  title: string
  summary: string
  authorName: string
  occurredOn?: string
  location?: string
  media?: Media
  postId?: number
}

const gamePath = (circleId: number, gameId?: number) =>
  '/circles/' + circleId + '/memory-games' + (gameId == null ? '' : '/' + gameId)

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

export function normalizeGamePage(value: unknown): MemoryGamePage {
  const raw = asRecord(value)
  return {
    items: Array.isArray(raw.items) ? (raw.items as MemoryGame[]) : [],
    nextCursor: (raw.nextCursor as number | string | null | undefined) ?? null,
  }
}

export function normalizeGameDetail(value: unknown): MemoryGameDetail {
  const raw = asRecord(value)
  const game = (raw.game ?? {}) as MemoryGame
  return {
    game,
    items: Array.isArray(raw.items) ? (raw.items as MemoryGameItem[]) : [],
    mySubmission: (raw.mySubmission as MemoryGameSubmission | null | undefined) ?? null,
    submissions: Array.isArray(raw.submissions) ? (raw.submissions as MemoryGameSubmission[]) : [],
    nextCursor: (raw.nextCursor as number | string | null | undefined) ?? null,
  }
}

export function localDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

export function isoDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error('请选择揭晓时间')
  return date.toISOString()
}

export function gameDateText(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '时间待定'
  return date.toLocaleString('zh-CN', {
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function isRevealDue(value: string, now = Date.now()): boolean {
  const timestamp = new Date(value).getTime()
  return Number.isFinite(timestamp) && timestamp <= now
}

export function revealPercent(
  item: Pick<MemoryGameItem, 'previewPercent'>,
  revealed: boolean,
): number {
  if (revealed) return 100
  const value = Number(item.previewPercent ?? 28)
  return Math.max(8, Math.min(96, Number.isFinite(value) ? value : 36))
}

export function submissionAnswers(
  items: MemoryGameItem[],
  drafts: Record<string, string>,
): string[] {
  return [...items]
    .sort((a, b) => a.position - b.position)
    .map((item) => drafts[String(item.id)] ?? '')
}

async function getMaterials(circleId: number): Promise<MemoryGameMaterial[]> {
  const [photoResult, storyResult] = await Promise.all([
    http.get<CirclePhotoPage>('/circles/' + circleId + '/photos'),
    http.get<FeedPage>('/posts', { params: { circleId, kind: 'MEMORY' } }),
  ])
  const materials: MemoryGameMaterial[] = []
  {
    for (const photo of photoResult.data.items ?? []) {
      materials.push({
        id: 'photo:' + photo.id,
        kind: 'PHOTO',
        title: photo.postTitle,
        summary: photo.caption || photo.occurredOn || '圈内照片',
        authorName: photo.uploader.displayName,
        occurredOn: photo.occurredOn ?? undefined,
        media: photo,
        postId: photo.postId,
      })
    }
  }
  {
    for (const post of storyResult.data.items ?? []) {
      materials.push({
        id: 'story:' + post.id,
        kind: 'STORY',
        title: post.title,
        summary: post.body,
        authorName: post.author.displayName,
        occurredOn: post.occurredOn,
        location: post.location,
        media: post.images[0],
        postId: post.id,
      })
    }
  }
  return materials
}

export const memoryGames = {
  list: async (circleId: number, cursor?: number | string) =>
    normalizeGamePage((await http.get(gamePath(circleId), { params: { cursor } })).data),
  detail: async (circleId: number, gameId: number, cursor?: number | string) =>
    normalizeGameDetail((await http.get(gamePath(circleId, gameId), { params: { cursor } })).data),
  editing: async (circleId: number, gameId: number) =>
    normalizeGameDetail((await http.get(gamePath(circleId, gameId) + '/editing')).data),
  create: async (circleId: number, input: MemoryGameInput) =>
    normalizeGameDetail((await http.post(gamePath(circleId), input)).data),
  edit: async (circleId: number, gameId: number, revision: number, input: MemoryGameInput) =>
    normalizeGameDetail((await http.put(gamePath(circleId, gameId), { ...input, revision })).data),
  submit: async (circleId: number, gameId: number, revision: number, answers: string[]) =>
    normalizeGameDetail(
      (await http.put(gamePath(circleId, gameId) + '/submission', { revision, answers })).data,
    ),
  reveal: async (circleId: number, gameId: number, revision: number) =>
    normalizeGameDetail(
      (await http.post(gamePath(circleId, gameId) + '/reveal', { revision, confirmed: true })).data,
    ),
  materials: getMaterials,
}

export function statusText(game: Pick<MemoryGame, 'status'>): string {
  if (game.status === 'REVEALED') return '答案已揭晓'
  if (game.status === 'CLOSED' || game.status === 'READY') return '已结束，等待揭晓'
  if (game.status === 'ARCHIVED') return '圈子已归档，只读回看'
  return '正在进行'
}

export function materialToInput(material: MemoryGameMaterial): MemoryGameItemInput {
  if (material.kind === 'PHOTO') {
    return {
      sourcePostId: material.postId!,
      mediaId: material.media?.id,
      clue: material.title,
      target: '时间、地点或人物',
      answer: '',
      story: '',
    }
  }
  return {
    sourcePostId: material.postId!,
    clue: material.title,
    answer: '',
    story: material.summary.slice(0, 2000),
  }
}

export type MemoryGameStory = Post
