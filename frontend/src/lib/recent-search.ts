import { http } from './api'

export const recentSearch = {
  list: (signal?: AbortSignal) => http.get<string[]>('/search/recent', { signal }).then(r => r.data),
  remember: (keyword: string, signal?: AbortSignal) =>
    http.post<string[]>('/search/recent', { keyword }, { signal }).then(r => r.data),
  forget: (keyword?: string, signal?: AbortSignal) =>
    http.delete<string[]>('/search/recent', { params: { keyword }, signal }).then(r => r.data),
}
