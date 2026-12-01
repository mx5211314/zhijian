import { Unzip, UnzipInflate } from 'fflate'
import { http } from './api'
import { randomUuid } from './crypto'
import { extractCaptureDate, prepareImageUpload } from './image-upload'

export const MAX_IMPORT_ITEMS = 200
const MIB = 1024 * 1024
export interface ImportItem {
  id: string
  kind: 'PHOTO' | 'TEXT'
  filename: string
  fingerprint?: string
  occurredOn?: string
  title: string
  body: string
  sourceKey?: string
}
export interface PreviewItem extends ImportItem {
  file?: File
  previewUrl?: string
  selected: boolean
  duplicate?: boolean
}
export interface MigrationItem extends ImportItem {
  order: number
  groupKey: string
  status: 'PENDING' | 'READY' | 'IMPORTED' | 'DUPLICATE'
  mediaId?: string
  postId?: number
}
export interface MigrationCounts { records: number; photos: number }
export interface MigrationJob {
  id: string
  circleId?: number
  circleName: string
  createdAt: string
  items: MigrationItem[]
  report: {
    total: number; imported: number; duplicates: number; remaining: number
    newRecords: number; newPhotos: number
    before: MigrationCounts; current: MigrationCounts; expected: MigrationCounts
    reconciled: boolean; sourcesIntact: boolean
  }
}
export interface ExportScope { circleId?: number; from?: string; to?: string; format: 'JSON' | 'ZIP' | 'PDF'; confirmed: boolean }
export const dataMigration = {
  async create(requestKey: string, circleId: number | undefined, items: ImportItem[]): Promise<MigrationJob> {
    return (await http.post('/data-migration/jobs', { requestKey, circleId, items })).data
  },
  async jobs(cursor?: string): Promise<{ items: MigrationJob[]; nextCursor?: string }> {
    return (await http.get('/data-migration/jobs', { params: { cursor } })).data
  },
  async get(id: string): Promise<MigrationJob> { return (await http.get('/data-migration/jobs/' + id)).data },
  async upload(id: string, itemId: string, file: File): Promise<MigrationJob> {
    const form = new FormData(); form.append('file', file)
    return (await http.post('/data-migration/jobs/' + id + '/items/' + itemId + '/photo', form, { timeout: 90000 })).data
  },
  async commit(id: string, groupKey: string): Promise<MigrationJob> {
    return (await http.post('/data-migration/jobs/' + id + '/commit', { groupKey }, { timeout: 90000 })).data
  },
  async preview(scope: ExportScope): Promise<{ counts: MigrationCounts; scope: string }> {
    return (await http.post('/data-migration/export/preview', scope)).data
  },
  async export(scope: ExportScope): Promise<Blob> {
    return (await http.post('/data-migration/export', scope, { responseType: 'blob', timeout: 120000 })).data
  },
}
export async function fingerprint(bytes: Uint8Array): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const result = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
    return Array.from(new Uint8Array(result), (v) => v.toString(16).padStart(2, '0')).join('')
  }
  const { sha256 } = await import('@noble/hashes/sha2.js')
  return Array.from(sha256(bytes), (v) => v.toString(16).padStart(2, '0')).join('')
}
export function validImportDate(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('日期需要使用 YYYY-MM-DD 格式。')
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || value < '0001-01-01' || value > '9998-12-31')
    throw new Error('日期无效，请检查年月日。')
  return value
}
export function markPreviewDuplicates(items: PreviewItem[]): PreviewItem[] {
  const seen = new Set<string>()
  return items.map((item) => {
    const key = item.kind + ':' + (item.fingerprint ?? item.body.trim().replaceAll('\r\n', '\n'))
    const duplicate = item.selected && seen.has(key)
    if (item.selected) seen.add(key)
    return { ...item, duplicate }
  })
}
export function importGroups(items: PreviewItem[]): { key: string; label: string; items: PreviewItem[]; records: number }[] {
  const groups = new Map<string, PreviewItem[]>()
  for (const item of items) {
    const key = item.occurredOn || 'undated'
    const group = groups.get(key) ?? []; group.push(item); groups.set(key, group)
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, rows]) => {
    const selected = rows.filter((i) => i.selected && !i.duplicate)
    const sourceRecords = new Set(selected.map((i) => i.sourceKey).filter(Boolean)).size
    const loose = selected.filter((i) => !i.sourceKey)
    const records = sourceRecords + loose.filter((i) => i.kind === 'TEXT').length + Math.ceil(loose.filter((i) => i.kind === 'PHOTO').length / 6)
    return { key, label: key === 'undated' ? '未注明日期' : key, items: rows, records }
  })
}
export async function photoPreview(file: File, extra: Partial<ImportItem> = {}): Promise<PreviewItem> {
  if (!file.size || file.size > 32 * MIB) throw new Error('原始照片需要在 32 MiB 内。')
  const source = new Uint8Array(await file.arrayBuffer())
  const capture = extractCaptureDate(source)
  const prepared = await prepareImageUpload(file)
  return { id: randomUuid(), kind: 'PHOTO', filename: file.name.slice(0, 255), title: '', body: '',
    occurredOn: capture, ...extra, fingerprint: await fingerprint(new Uint8Array(await prepared.arrayBuffer())),
    file: prepared, previewUrl: URL.createObjectURL(prepared), selected: true }
}
export function textPreview(body: string, filename = '粘贴的文字', extra: Partial<ImportItem> = {}): PreviewItem {
  const content = body.replace(/^\uFEFF/, '').trim()
  if (!content) throw new Error(filename + ' 没有可导入的文字。')
  if (content.length > 10000) throw new Error(filename + ' 超过 10000 字，请拆分后导入。')
  return { id: randomUuid(), kind: 'TEXT', filename: filename.slice(0, 255), title: filename.replace(/\.(txt|md)$/i, '').slice(0, 100),
    body: content, selected: true, ...extra }
}
function archivePath(value: string): string {
  if (!value || value.includes('\\') || value.startsWith('/') || value.includes(':') || value.includes('\0') || value.split('/').some((p) => p === '..' || p === '.'))
    throw new Error('ZIP 中包含无效路径。')
  return value
}
/** 分块解压并限制真实输出字节，拒绝伪造未压缩大小的压缩炸弹。 */
export function readMigrationZip(bytes: Uint8Array): Map<string, Uint8Array> {
  if (bytes.length < 22 || bytes.length > 64 * MIB) throw new Error('ZIP 需完整且不超过 64 MiB。')
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = bytes.length - 22
  while (end >= Math.max(0, bytes.length - 65557) && data.getUint32(end, true) !== 0x06054b50) end--
  if (end < Math.max(0, bytes.length - 65557) || data.getUint32(end, true) !== 0x06054b50) throw new Error('ZIP 目录损坏。')
  if (data.getUint16(end + 4, true) || data.getUint16(end + 6, true)) throw new Error('不支持分卷 ZIP。')
  const count = data.getUint16(end + 10, true), directorySize = data.getUint32(end + 12, true)
  let at = data.getUint32(end + 16, true), total = 0
  if (count > 2000 || count === 65535 || at + directorySize > end) throw new Error('ZIP 条目过多或目录无效。')
  const expected = new Map<string, number>()
  for (let index = 0; index < count; index++) {
    if (at + 46 > end || data.getUint32(at, true) !== 0x02014b50) throw new Error('ZIP 目录损坏。')
    const flags = data.getUint16(at + 8, true), method = data.getUint16(at + 10, true), size = data.getUint32(at + 24, true)
    const nameSize = data.getUint16(at + 28, true), extra = data.getUint16(at + 30, true), comment = data.getUint16(at + 32, true)
    const localAt = data.getUint32(at + 42, true)
    if (flags & 1 || ![0, 8].includes(method)) throw new Error('不支持加密或该压缩方式的 ZIP。')
    if (at + 46 + nameSize + extra + comment > end || localAt + 30 > bytes.length || data.getUint32(localAt, true) !== 0x04034b50) throw new Error('ZIP 文件头无效。')
    if (data.getUint16(localAt + 6, true) & 1) throw new Error('不支持加密 ZIP。')
    const name = archivePath(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameSize)))
    if (expected.has(name) || size > 96 * MIB || (!name.endsWith('records.json') && size > 32 * MIB)) throw new Error('ZIP 路径重复或文件过大。')
    total += size; if (total > 96 * MIB) throw new Error('ZIP 解压总量最多 96 MiB。')
    expected.set(name, size); at += 46 + nameSize + extra + comment
  }
  const files = new Map<string, Uint8Array>(); let realTotal = 0, visited = 0
  const unzip = new Unzip((file) => {
    archivePath(file.name)
    if (!expected.has(file.name) || files.has(file.name) || ++visited > 2000) throw new Error('ZIP 条目与目录不一致。')
    const chunks: Uint8Array[] = []; let length = 0
    file.ondata = (error, chunk, final) => {
      if (error) throw new Error('ZIP 文件解压失败。')
      length += chunk.length; realTotal += chunk.length
      if (length > expected.get(file.name)! || realTotal > 96 * MIB) throw new Error('ZIP 实际解压大小超出限制。')
      chunks.push(chunk)
      if (final) {
        if (length !== expected.get(file.name)) throw new Error('ZIP 文件大小不一致。')
        const value = new Uint8Array(length); let offset = 0
        for (const part of chunks) { value.set(part, offset); offset += part.length }
        files.set(file.name, value)
      }
    }; file.start()
  })
  unzip.register(UnzipInflate)
  for (let offset = 0; offset < bytes.length; offset += 32768) unzip.push(bytes.subarray(offset, offset + 32768), offset + 32768 >= bytes.length)
  if (files.size !== expected.size) throw new Error('ZIP 文件不完整。')
  return files
}
type JsonRecord = Record<string, unknown>
function object(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSON 记录格式不正确。')
  return value as JsonRecord
}
async function archiveItems(value: unknown, files?: Map<string, Uint8Array>): Promise<PreviewItem[]> {
  const root = Array.isArray(value) ? { records: value } : object(value)
  const records = root.records
  if (!Array.isArray(records)) throw new Error('JSON 需要包含 records 数组。')
  const additions = root.ownContributions ?? []
  if (!Array.isArray(additions)) throw new Error('本人补充格式不正确。')
  const all = [...records, ...additions]
  if (all.length > MAX_IMPORT_ITEMS) throw new Error('每批最多 200 个文字与照片条目，请拆分归档。')
  let count = all.length
  for (const source of all) {
    const images = object(source).images ?? []
    if (!Array.isArray(images) || images.length > 6) throw new Error('每条归档记录最多包含 6 张照片。')
    count += images.length
  }
  if (count > MAX_IMPORT_ITEMS) throw new Error('展开归档后超过 200 个条目，请拆分归档。')
  const result: PreviewItem[] = []
  try {
    for (const [index, source] of all.entries()) {
      const row = object(source), sourceKey = randomUuid(), occurredOn = validImportDate(row.occurredOn)
      if (typeof row.body !== 'string' || (row.title !== undefined && typeof row.title !== 'string')) throw new Error('JSON 正文或标题格式不正确。')
      const title = typeof row.title === 'string' ? row.title : index < records.length ? '' : '我写的补充'
      if (title.length > 100) throw new Error('归档标题超过 100 字。')
      result.push(textPreview(row.body, '归档记录 ' + (index + 1), { title, occurredOn, sourceKey }))
      for (const sourceImage of (row.images ?? []) as unknown[]) {
        const image = object(sourceImage), path = typeof image.path === 'string' ? archivePath(image.path) : ''
        const mime = image.contentType === 'image/png' || path.endsWith('.png') ? 'image/png' : 'image/jpeg'
        let bytes: Uint8Array | undefined
        if (files) bytes = files.get(path)
        else if (typeof image.data === 'string' && image.data.length <= 44 * MIB) {
          const raw = atob(image.data); bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0))
        }
        if (!bytes || bytes.length > 32 * MIB) throw new Error('归档缺少照片文件或照片过大：' + path)
        const caption = typeof image.caption === 'string' ? image.caption : ''
        result.push(await photoPreview(new File([new Uint8Array(bytes)], path.split('/').pop() || '归档照片.jpg', { type: mime }), { occurredOn, sourceKey, body: caption.slice(0, 300) }))
      }
    }return result
  } catch (cause) {releasePreviews(result);throw cause}
}
export async function readImportFiles(files: File[], onProgress?: (name: string) => void): Promise<{ items: PreviewItem[]; errors: string[] }> {
  if (files.length > MAX_IMPORT_ITEMS) throw new Error('每批最多选择 200 个文件。')
  const items: PreviewItem[] = [], errors: string[] = []
  for (const file of files) {
    onProgress?.(file.name)
    try {
      let next: PreviewItem[]
      if (/\.zip$/i.test(file.name)) {
        const archive = readMigrationZip(new Uint8Array(await file.arrayBuffer())), data = archive.get('records.json')
        if (!data) throw new Error('ZIP 根目录中未找到 records.json。')
        next = await archiveItems(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)), archive)
      } else if (/\.json$/i.test(file.name)) {
        if (file.size > 96 * MIB) throw new Error('JSON 最多 96 MiB。')
        next = await archiveItems(JSON.parse(await file.text()))
      } else if (/\.(txt|md)$/i.test(file.name)) {
        if (file.size > 100 * 1024) throw new Error('文字文件过大，请拆分。')
        next = [textPreview(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()), file.name)]
      } else {
        next = [await photoPreview(file)]
      }
      if (items.length + next.length > MAX_IMPORT_ITEMS) { releasePreviews(next); throw new Error('本批展开后超过 200 个条目，请分批选择。') }
      items.push(...next)
    } catch (cause) { errors.push(file.name + '：' + (cause instanceof Error ? cause.message : '无法读取')) }
  }return { items: markPreviewDuplicates(items), errors }
}
export function releasePreviews(items: PreviewItem[]) { for (const item of items) if (item.previewUrl) URL.revokeObjectURL(item.previewUrl) }
export function manifest(items: PreviewItem[]): ImportItem[] {
  return items.filter((i) => i.selected).map(({ id, kind, filename, fingerprint, occurredOn, title, body, sourceKey }) =>
    ({ id, kind, filename, fingerprint, occurredOn: validImportDate(occurredOn), title, body, sourceKey }))
}
