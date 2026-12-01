import { http } from './api'

export const helpCategories = {
  ACCOUNT: '账号与登录',
  CIRCLES: '圈子与成员',
  RECORDS: '记录与发布',
  UPLOADS: '照片与上传',
  PRIVACY: '权限与隐私',
  FEEDBACK: '问题与反馈',
} as const
export type HelpCategory = keyof typeof helpCategories
export interface HelpSummary {
  id: number
  slug: string
  title: string
  summary: string
  kind: 'FAQ' | 'GUIDE'
  category: HelpCategory
  updatedAt: string
}
export interface HelpArticle extends HelpSummary {
  body: string
}
export interface ManagedHelpArticle extends HelpArticle {
  status: 'DRAFT' | 'PUBLISHED'
  revision: number
}
export type HelpInput = Omit<ManagedHelpArticle, 'id' | 'updatedAt'>
export const helpApi = {
  list: (params: { query?: string; kind?: string; category?: string } = {}, signal?: AbortSignal) =>
    http.get<HelpSummary[]>('/help', { params, signal }).then((r) => r.data),
  detail: (slug: string, signal?: AbortSignal) =>
    http.get<HelpArticle>('/help/' + encodeURIComponent(slug), { signal }).then((r) => r.data),
  managed: () => http.get<ManagedHelpArticle[]>('/admin/help').then((r) => r.data),
  save: (data: HelpInput, id?: number) =>
    (id
      ? http.put<ManagedHelpArticle>('/admin/help/' + id, data)
      : http.post<ManagedHelpArticle>('/admin/help', data)
    ).then((r) => r.data),
}
