import type { JoinRequestStatus } from '../types'
export const joinStatus: Record<JoinRequestStatus, string> = {
  PENDING: '等待确认',
  APPROVED: '已通过',
  REJECTED: '未通过',
  WITHDRAWN: '已撤回',
  CANCELLED: '已取消',
  EXPIRED: '已过期',
  MEMBER: '已在圈内',
}
export const joinDescription: Record<JoinRequestStatus, string> = {
  PENDING: '圈主或管理员确认后，你就可以查看圈里的故事。',
  APPROVED: '申请已通过，可以进入圈子看看了。',
  REJECTED: '这次申请未通过。如需重新申请，请向朋友获取新邀请。',
  WITHDRAWN: '你已撤回这次申请。重新申请需要一条新邀请。',
  CANCELLED: '邀请已撤销或圈子已归档。如有需要，请联系邀请你的朋友。',
  EXPIRED: '这次申请已过有效期，请向朋友获取新邀请。',
  MEMBER: '你已经是这个圈子的成员。',
}
export function joinDate(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}
