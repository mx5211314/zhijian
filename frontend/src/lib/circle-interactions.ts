import { http } from './api'
import { isAxiosError } from 'axios'
import type { CirclePoll, CreatePoll, Post, Notification, Comment, Member } from '../types'

export const interactions = {
  members: (circleId: number) => http.get<Member[]>(`/circles/${circleId}/mentionable-members`).then(r => r.data),
  polls: (circleId: number, cursor?: number, signal?: AbortSignal) =>
    http.get<{ items: CirclePoll[]; nextCursor?: number | null }>(`/circles/${circleId}/polls`, { params: { cursor }, signal }).then(r => r.data),
  poll: (circleId: number, id: number) =>
    http.get<CirclePoll>(`/circles/${circleId}/polls/${id}`).then(r => r.data),
  createPoll: (circleId: number, data: CreatePoll) =>
    http.post<CirclePoll>(`/circles/${circleId}/polls`, data).then(r => r.data),
  vote: (circleId: number, id: number, optionIds: number[], revision: number) =>
    http.put<CirclePoll>(`/circles/${circleId}/polls/${id}/vote`, { optionIds, revision }).then(r => r.data),
  pins: (circleId: number, signal?: AbortSignal) =>
    http.get<Post[]>(`/circles/${circleId}/pins`, { signal }).then(r => r.data),
  pin: (id: number, active: boolean) =>
    http.put<Post>(`/posts/${id}/pin`, { active }).then(r => r.data),
  orderPins: (circleId: number, postIds: number[]) =>
    http.put<Post[]>(`/circles/${circleId}/pins/order`, { postIds }).then(r => r.data),
}

export function interactionAccessLost(error: unknown) {
  return isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0)
}

export function interactionLabel(item: Pick<Notification, 'kind' | 'targetType'>) {
  if (item.kind === 'REPLY') return '回复了你的评论'
  if (item.kind === 'MENTION') return item.targetType === 'COMMENT' ? '在评论中提到了你' : item.targetType === 'CONTRIBUTION' ? '在补充回忆中提到了你' : '在记录中提到了你'
  return item.kind === 'CONTRIBUTION' ? '补充了共同回忆' : '评论了你的记录'
}

export function commentThreads(comments: Comment[]) {
  const threads = new Map<number, { id: number; root?: Comment; replies: Comment[] }>()
  for (const comment of comments) {
    const id = comment.threadRootId ?? comment.id
    const thread = threads.get(id) ?? { id, replies: [] }
    if (comment.threadRootId) thread.replies.push(comment)
    else thread.root = comment
    threads.set(id, thread)
  }
  return [...threads.values()].sort((a, b) => a.id - b.id)
}
