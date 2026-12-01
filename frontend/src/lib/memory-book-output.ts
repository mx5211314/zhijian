import { http } from './api'

export type OutputFormat = 'BOOK' | 'PHOTOS' | 'IMAGES'
export interface OutputRequest {
  revision: number
  format: OutputFormat
  photosPerPage: 1 | 4
  shareUrl?: string
  confirmed: boolean
}
export interface OutputPreview {
  title: string
  recordCount: number
  photoCount: number
  pageCount: number
  lowResolutionCount: number
  shared: boolean
}
export function memoryBookShareUrl(id: number, origin = window.location.origin) {
  return new URL(`/memory-books?book=${id}`, origin).href
}
async function binary(path: string, input: unknown): Promise<Blob> {
  try {
    return (await http.post<Blob>(path, input, { responseType: 'blob', timeout: 120000 })).data
  } catch (cause) {
    const data = (cause as { response?: { data?: unknown } }).response?.data
    if (data instanceof Blob) {
      let parsed: unknown
      try {
        parsed = JSON.parse(await data.text())
      } catch {
        /* 非 JSON 错误交由统一错误处理。 */
      }
      if (
        parsed &&
        typeof parsed === 'object' &&
        'message' in parsed &&
        typeof parsed.message === 'string'
      )
        throw new Error(parsed.message)
    }
    throw cause
  }
}
export const memoryBookOutput = {
  preview: (id: number, input: OutputRequest) =>
    http.post<OutputPreview>(`/memory-books/${id}/output/preview`, input).then((r) => r.data),
  download: (id: number, input: OutputRequest) => binary(`/memory-books/${id}/output`, input),
  qr: (id: number, revision: number, shareUrl: string) =>
    binary(`/memory-books/${id}/output/qr`, { revision, shareUrl }),
}
export function downloadBookBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}
