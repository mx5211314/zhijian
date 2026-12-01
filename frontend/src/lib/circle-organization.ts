import { http } from './api'
import type { Circle } from '../types'

export interface ArchiveImpact {
  circleId: number
  memberCount: number
  postCount: number
  photoCount: number
  activeInviteCount: number
  pendingRequestCount: number
  publicLinkCount: number
}
export const circleOrganization = {
  save: (circles: readonly Circle[]) => http.put<Circle[]>('/circles/organization', {
    circleIds: circles.map(c => c.id), pinnedCircleIds: circles.filter(c => c.pinned).map(c => c.id),
  }).then(r => r.data),
  snooze: (id: number) => http.post<Circle>('/circles/' + id + '/organization/snooze').then(r => r.data),
  impact: (id: number) => http.get<ArchiveImpact>('/circles/' + id + '/archive-impact').then(r => r.data),
}

export function toggleCirclePin(circles: readonly Circle[], id: number): Circle[] {
  return circles.map(c => c.id === id ? { ...c, pinned: !c.pinned } : c)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
}
export function moveCircle(circles: readonly Circle[], id: number, direction: -1 | 1): Circle[] {
  const result = [...circles], index = result.findIndex(c => c.id === id), target = index + direction
  const current = result[index], neighbor = result[target]
  if (current && neighbor && !!current.pinned === !!neighbor.pinned) {
    result[index] = neighbor; result[target] = current
  }
  return result
}
export function archiveImpactMessage(impact: ArchiveImpact): string {
  return `本次归档涉及 ${impact.memberCount} 位成员；保留你可见的 ${impact.postCount} 件记录、${impact.photoCount} 张照片及其他圈内资料。` +
    `将撤销 ${impact.activeInviteCount} 条有效邀请、取消 ${impact.pendingRequestCount} 个待处理入圈申请、撤回 ${impact.publicLinkCount} 条公开链接。` +
    '所有当前成员仍可只读查看，发布、评论、共同补充和圈子管理暂停。原作者仍可删除自己的内容，成员仍可退出。圈主可恢复圈子，但旧邀请与公开链接不会恢复。以上数量为预览时快照。'
}
