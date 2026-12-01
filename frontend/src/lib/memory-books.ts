import { http } from './api'
import type { Media } from '../types'

export type BookKind = 'MONTHLY' | 'YEARLY' | 'TOPIC'
export interface MemorySource {
  id: number
  revision: number
  title: string
  body: string
  occurredOn?: string
  timeLabel: string
  circleId?: number
  images: Media[]
}
export interface MemoryBook {
  id: number
  kind: BookKind
  title: string
  status: 'DRAFT' | 'SAVED' | 'SHARED'
  circleId?: number
  owner: boolean
  invited: boolean
  revision: number
  updatedAt: string
}
export interface BookEntry {
  id: number
  postId?: number
  title: string
  body: string
  chapter: string
  occurredOn?: string
  timeLabel: string
  authorName: string
  images: Media[]
  availableImages: Media[]
  available: boolean
}
export interface BookSubmission {
  id: number
  authorId: number
  authorName: string
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN'
  source?: MemorySource
  available: boolean
}
export interface BookDetail {
  participants?: string[]
  coverTheme?: 'FOREST' | 'PAPER' | 'OCEAN'
  book: MemoryBook
  description: string
  from?: string
  to?: string
  coverMediaId?: string
  entries: BookEntry[]
  submissions: BookSubmission[]
  invitations: { userId: number; displayName: string }[]
  canEdit: boolean
  canSubmit: boolean
  canShare: boolean
}
export interface BookEdit {
  participants: string[]
  coverTheme: 'FOREST' | 'PAPER' | 'OCEAN'
  revision: number
  title: string
  description: string
  coverMediaId: string | null
  entries: { id: number; title: string; body: string; chapter: string; mediaIds: string[] }[]
}
export interface ExportScope {
  circleId?: number
  from?: string
  to?: string
  includeUndated: boolean
  includeAuthorizedContributions: boolean
  confirmed: boolean
}
export interface ExportConsent {
  contributionId: number
  postId: number
  body: string
  revision: number
  allowed: boolean
  available: boolean
  canGrant: boolean
  canRevoke: boolean
}
export interface ExportConsentPage {
  items: ExportConsent[]
  nextCursor?: number
}
export function periodRange(kind: BookKind, value: string): { from: string; to: string } {
  const match = /^(\d{1,4})(?:-(\d{2}))?$/.exec(value)
  if (
    !match ||
    Number(match[1]) < 1 ||
    (kind === 'MONTHLY' && (!match[2] || Number(match[2]) < 1 || Number(match[2]) > 12))
  )
    throw new Error('请选择有效的月份或年份')
  const year = match[1]!.padStart(4, '0')
  if (kind === 'YEARLY') return { from: `${year}-01-01`, to: `${year}-12-31` }
  const month = match[2]!
  const date = new Date(0)
  date.setUTCFullYear(Number(year), Number(month), 0)
  return { from: `${year}-${month}-01`, to: `${year}-${month}-${date.getUTCDate()}` }
}
export function bookEdit(detail: BookDetail): BookEdit {
  return {
    participants: [...(detail.participants ?? [])],
    coverTheme: detail.coverTheme ?? 'FOREST',
    revision: detail.book.revision,
    title: detail.book.title,
    description: detail.description,
    coverMediaId: detail.coverMediaId ?? null,
    entries: detail.entries.map((entry) => ({
      id: entry.id,
      title: entry.title,
      body: entry.body,
      chapter: entry.chapter,
      mediaIds: entry.images.map((m) => m.id),
    })),
  }
}
export function moveBookItem<T>(items: T[], index: number, delta: number) {
  const next = index + delta
  if (index < 0 || index >= items.length || next < 0 || next >= items.length) return
  const [item] = items.splice(index, 1)
  items.splice(next, 0, item!)
}
export const memoryBooks = {
  list: () => http.get<MemoryBook[]>('/memory-books').then((r) => r.data),
  detail: (id: number) => http.get<BookDetail>(`/memory-books/${id}`).then((r) => r.data),
  create: (input: {
    kind: BookKind
    title: string
    circleId?: number
    from?: string
    to?: string
    generate: boolean
  }) => http.post<BookDetail>('/memory-books', input).then((r) => r.data),
  edit: (id: number, input: BookEdit) =>
    http.put<BookDetail>(`/memory-books/${id}`, input).then((r) => r.data),
  sources: (params: {
    circleId?: number
    from?: string
    to?: string
    search?: string
    cursor?: number
  }) =>
    http
      .get<{ items: MemorySource[]; nextCursor?: number }>('/memory-books/sources', { params })
      .then((r) => r.data),
  add: (id: number, revision: number, source: MemorySource) =>
    http
      .post<BookDetail>(`/memory-books/${id}/entries`, {
        revision,
        postId: source.id,
        sourceRevision: source.revision,
      })
      .then((r) => r.data),
  confirm: (id: number, revision: number, share: boolean) =>
    http
      .post<BookDetail>(`/memory-books/${id}/confirm`, { revision, share, confirmed: true })
      .then((r) => r.data),
  remove: (id: number, revision: number) =>
    http.delete(`/memory-books/${id}`, { params: { revision } }),
  invite: (id: number, revision: number, userId: number) =>
    http
      .post<BookDetail>(`/memory-books/${id}/invitations`, { revision, userId })
      .then((r) => r.data),
  submit: (id: number, source: MemorySource, outputAllowed = false) =>
    http
      .post<BookDetail>(`/memory-books/${id}/submissions`, {
        postId: source.id,
        sourceRevision: source.revision,
        outputAllowed,
      })
      .then((r) => r.data),
  decide: (id: number, submission: number, revision: number, accept: boolean) =>
    http
      .post<BookDetail>(`/memory-books/${id}/submissions/${submission}/decision`, {
        revision,
        accept,
      })
      .then((r) => r.data),
  withdraw: (id: number, submission: number) =>
    http.delete<BookDetail>(`/memory-books/${id}/submissions/${submission}`).then((r) => r.data),
  consents: (cursor?: number) =>
    http
      .get<ExportConsentPage>('/personal-export/consents', { params: { cursor } })
      .then((r) => r.data),
  consent: (source: ExportConsent, allowed: boolean) =>
    http.put(`/personal-export/consents/${source.contributionId}`, {
      revision: source.revision,
      allowed,
    }),
  export: async (input: ExportScope) => {
    try {
      return (
        await http.post<Blob>('/personal-export', input, { responseType: 'blob', timeout: 120000 })
      ).data
    } catch (cause) {
      const error = cause as { response?: { data?: Blob } }
      if (error.response?.data instanceof Blob) {
        try {
          const result: unknown = JSON.parse(await error.response.data.text())
          if (
            result &&
            typeof result === 'object' &&
            'message' in result &&
            typeof result.message === 'string'
          )
            throw new Error(result.message)
        } catch (parsed) {
          if (parsed instanceof Error && !(parsed instanceof SyntaxError)) throw parsed
        }
      }
      throw cause
    }
  },
}
