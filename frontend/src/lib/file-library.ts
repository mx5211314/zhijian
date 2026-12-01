import { isAxiosError } from 'axios'
import { http } from './api'

export const fileCategories = {
  ITINERARY: '行程',
  GUIDE: '攻略',
  RECEIPT: '票据',
  REFERENCE: '资料',
} as const
export type FileCategory = keyof typeof fileCategories
export const LIBRARY_FILE_ACCEPT = '.pdf,.docx,.xlsx,.pptx,.odt,.ods,.odp,.txt,.csv,.md'
export interface FileReference {
  id: number
  title: string
  kind: 'post' | 'activity'
}
export interface LibraryFile {
  id: number
  circleId: number
  creatorId: number
  title: string
  category: FileCategory
  description: string
  currentVersion: number
  revision: number
  filename: string
  size: number
  contentType: string
  updatedAt: string
  note: string
  post?: FileReference | null
  activity?: FileReference | null
  canManage: boolean
}
export interface FileVersion {
  number: number
  filename: string
  size: number
  contentType: string
  note: string
  createdAt: string
  uploaderId: number
  sha256: string
}
export interface FileMetadata {
  title: string
  category: FileCategory
  description: string
  postId?: number | null
  activityId?: number | null
}
export interface LibraryDetail {
  file: LibraryFile
  versions: FileVersion[]
}
export interface FilePage {
  items: LibraryFile[]
  nextCursor?: number | null
}
export interface FileFilters {
  category?: string
  search?: string
  cursor?: number
  postId?: number
  activityId?: number
}
const path = (circleId: number, id?: number) =>
  `/circles/${circleId}/files${id === undefined ? '' : '/' + id}`
function multipart(data: object) {
  const form = new FormData()
  for (const [key, value] of Object.entries(data))
    if (value !== null && value !== undefined) {
      if (value instanceof Blob) form.append(key, value)
      else form.append(key, String(value))
    }
  return form
}
export const fileLibrary = {
  list: (circleId: number, filters: FileFilters = {}, signal?: AbortSignal) =>
    http.get<FilePage>(path(circleId), { params: filters, signal }).then((r) => r.data),
  detail: (circleId: number, id: number, signal?: AbortSignal) =>
    http.get<LibraryDetail>(path(circleId, id), { signal }).then((r) => r.data),
  create: (
    circleId: number,
    data: FileMetadata & { file: File; note: string; requestKey: string },
  ) =>
    http
      .post<LibraryFile>(path(circleId), multipart(data), { timeout: 120000 })
      .then((r) => r.data),
  edit: (circleId: number, id: number, data: FileMetadata & { revision: number }) =>
    http.patch<LibraryFile>(path(circleId, id), data).then((r) => r.data),
  version: (
    circleId: number,
    id: number,
    data: { file: File; note: string; revision: number; requestKey: string },
  ) =>
    http
      .post<LibraryFile>(path(circleId, id) + '/versions', multipart(data), { timeout: 120000 })
      .then((r) => r.data),
  remove: (circleId: number, id: number, revision: number) =>
    http.delete(path(circleId, id), { params: { revision } }),
  references: (
    circleId: number,
    kind: string,
    search = '',
    cursor?: number,
    signal?: AbortSignal,
  ) =>
    http
      .get<{ items: FileReference[]; nextCursor?: number | null }>(path(circleId) + '/references', {
        params: { kind, search, cursor },
        signal,
      })
      .then((r) => r.data),
  download: async (
    circleId: number,
    id: number,
    filename: string,
    version?: number,
    signal?: AbortSignal,
  ) => {
    const response = await http.get<Blob>(path(circleId, id) + '/download', {
      params: { version },
      responseType: 'blob',
      signal,
      timeout: 120000,
    })
    const url = URL.createObjectURL(response.data)
    try {
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.append(link)
      link.click()
      link.remove()
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  },
}
export function fileAccessLost(error: unknown) {
  return isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0)
}
export function fileConflict(error: unknown) {
  return isAxiosError(error) && error.response?.status === 409
}
export function fileUncertain(error: unknown) {
  return isAxiosError(error) && (!error.response || error.response.status >= 500)
}
export function libraryFileProblem(file: Pick<File, 'name' | 'size'>) {
  if (!file.size || file.size > 8 * 1024 * 1024) return '请选择非空且不超过 8 MB 的文件。'
  const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!LIBRARY_FILE_ACCEPT.split(',').includes(extension))
    return '支持 PDF、DOCX、XLSX、PPTX、ODT、ODS、ODP、TXT、CSV 和 MD 文件。'
  return ''
}
export function fileSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.ceil(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
