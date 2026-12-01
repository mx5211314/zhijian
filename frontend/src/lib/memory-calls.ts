import { http } from './api'
import type { Media, User } from '../types'

export type RevealMode = 'SEALED' | 'IMMEDIATE'
export interface MemoryCallInput {
  title: string
  prompt: string
  deadline: string
  revealMode: RevealMode
}
export interface MemoryCall extends MemoryCallInput {
  id: number
  circleId: number
  organizer: User
  status: 'OPEN' | 'CLOSED' | 'REVEALED'
  revision: number
  resultPostId: number | null
  canSubmit: boolean
  canEdit: boolean
  canClose: boolean
  canReveal: boolean
}
export interface MemorySubmission {
  id: number
  author: User
  body: string
  revision: number
  createdAt: string
  updatedAt: string
  images: Media[]
}
export interface MemoryCallDetail {
  call: MemoryCall
  mySubmission: MemorySubmission | null
  submissions: MemorySubmission[]
  nextCursor: number | null
}
const path = (circleId: number, id?: number) =>
  '/circles/' + circleId + '/memory-calls' + (id == null ? '' : '/' + id)

export const memoryCalls = {
  list: (circleId: number, cursor?: number) =>
    http
      .get<{ items: MemoryCall[]; nextCursor: number | null }>(path(circleId), {
        params: { cursor },
      })
      .then((r) => r.data),
  detail: (circleId: number, id: number, cursor?: number) =>
    http.get<MemoryCallDetail>(path(circleId, id), { params: { cursor } }).then((r) => r.data),
  create: (circleId: number, input: MemoryCallInput) =>
    http.post<MemoryCallDetail>(path(circleId), input).then((r) => r.data),
  edit: (circleId: number, id: number, input: MemoryCallInput & { revision: number }) =>
    http.put<MemoryCallDetail>(path(circleId, id), input).then((r) => r.data),
  submit: (
    circleId: number,
    id: number,
    input: { revision: number; body: string; mediaIds: string[] },
  ) => http.put<MemoryCallDetail>(path(circleId, id) + '/submission', input).then((r) => r.data),
  close: (circleId: number, id: number, revision: number) =>
    http.post<MemoryCallDetail>(path(circleId, id) + '/close', { revision }).then((r) => r.data),
  reveal: (circleId: number, id: number, revision: number, submissionIds: number[]) =>
    http
      .post<MemoryCallDetail>(path(circleId, id) + '/reveal', {
        revision,
        submissionIds,
        confirmed: true,
      })
      .then((r) => r.data),
}

export function deadlineInput(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function deadlineIso(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now())
    throw new Error('请选择未来的截止时间')
  return date.toISOString()
}
