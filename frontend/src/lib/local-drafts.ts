import type { CreatePost, Draft, DraftInput, Media, Post } from '../types'
import { randomUuid } from './crypto'
import type { PhotoMetadata } from './photo-metadata'

const DATABASE = 'between-private-writing'
const STORE = 'drafts'
const OWNER = 'between:writing-owner'
const JOURNAL = 'between:writing:'
export const LOCAL_DRAFT_EVENT = 'between:local-drafts-changed'
export const LOCAL_LOGOUT_EVENT = 'between:local-logout'

export interface WritingOwner {
  id: number
  grant: string
}
export interface PendingPhoto extends PhotoMetadata {
  id: string
  name: string
  file: Blob
  caption?: string
  captureDate?: string
  fingerprint?: string
  perceptualHash?: string
}
export interface LocalDraft {
  id: string
  ownerId: number
  mode: 'new' | 'draft' | 'edit'
  remoteId?: number
  revision: number
  cloudSavedAt?: string
  content: CreatePost
  images: Media[]
  photos: PendingPhoto[]
  photoOrder?: string[]
  captureDates?: Record<string, string>
  photoReviewSignature?: string
  baseline: string
  updatedAt: number
  dirty: boolean
  pendingCreate?: { key: string; input: DraftInput }
  pendingPublish?: { key: string; draftId: number; revision: number }
}
type Journal = Omit<LocalDraft, 'photos'> & {
  photoIds: string[]
  photoDetails?: Omit<PendingPhoto, 'file' | 'name'>[]
}
let database: Promise<IDBDatabase> | undefined

export function writingOwner(): WritingOwner | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(OWNER) ?? 'null') as WritingOwner | null
    return value &&
      Number.isSafeInteger(value.id) &&
      value.id > 0 &&
      typeof value.grant === 'string'
      ? value
      : undefined
  } catch {
    return undefined
  }
}
export function rememberWritingOwner(id: number): WritingOwner | undefined {
  if (typeof localStorage === 'undefined') return undefined
  try {
    const previous = writingOwner()
    if (previous?.id === id) return previous
    const owner = { id, grant: randomUuid() }
    localStorage.setItem(OWNER, JSON.stringify(owner))
    return owner
  } catch {
    return undefined
  }
}
function permitted(owner: WritingOwner): boolean {
  const current = writingOwner()
  return current?.id === owner.id && current.grant === owner.grant
}
function openDatabase(): Promise<IDBDatabase> {
  if (!database)
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close()
          database = undefined
        }
        resolve(request.result)
      }
      request.onerror = () => {
        database = undefined
        reject(request.error)
      }
      request.onblocked = () =>
        reject(new Error('本机草稿存储暂时被其他页面占用，请关闭旧页面后重试。'))
    })
  return database
}
async function transaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const request = operation(tx.objectStore(STORE))
    tx.oncomplete = () => resolve(request.result)
    tx.onerror = () => reject(tx.error ?? request.error)
    tx.onabort = () => reject(tx.error ?? new Error('本机草稿保存被中断。'))
  })
}
function announce() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LOCAL_DRAFT_EVENT))
}
export function contentSignature(content: CreatePost): string {
  return JSON.stringify({
    kind: content.kind,
    visibility: content.visibility,
    circleId: content.visibility === 'SELF' ? null : (content.circleId ?? null),
    title: content.title,
    body: content.body,
    occurredOn: content.occurredOn || null,
    timeLabel: content.timeLabel,
    location: content.location,
    linkUrl: content.linkUrl,
    mediaIds: content.mediaIds,
    mentionUserIds: [...(content.mentionUserIds ?? [])].sort((a, b) => a - b),
    mediaCaptions: Object.fromEntries(
      content.mediaIds.map((id) => [id, content.mediaCaptions?.[id] ?? '']),
    ),
  })
}
export function contentFromRemote(source: Draft | Post): CreatePost {
  return {
    kind: source.kind,
    visibility: source.visibility,
    circleId: source.circleId,
    title: source.title,
    body: source.body,
    occurredOn: source.occurredOn,
    timeLabel: source.timeLabel,
    location: source.location,
    linkUrl: source.linkUrl,
    mediaIds: source.images.map((image) => image.id),
    mentionUserIds: source.mentions?.map((person) => person.id) ?? [],
    mediaCaptions: Object.fromEntries(
      source.images.map((image) => [image.id, image.caption ?? '']),
    ),
  }
}
export function needsSync(draft: LocalDraft): boolean {
  return draft.dirty || draft.photos.length > 0 || !!draft.pendingCreate || !!draft.pendingPublish
}
export function localDraftView(draft: LocalDraft): Draft {
  return {
    ...draft.content,
    id: draft.remoteId ?? -1,
    revision: draft.revision,
    localDraftId: draft.id,
    circleName: draft.content.visibility === 'SELF' ? '仅自己' : '原来选择的圈子',
    images: draft.images,
    createdAt: new Date(draft.updatedAt).toISOString(),
    updatedAt: new Date(draft.updatedAt).toISOString(),
    canPublish: false,
  }
}

/** 同步文字日志先写，避免页面终止时尚未完成的异步事务丢掉最后输入。 */
export function journalDraft(draft: LocalDraft, owner: WritingOwner): void {
  if (!permitted(owner) || draft.ownerId !== owner.id)
    throw new Error('本机写作已退出，请重新登录。')
  const { photos, ...rest } = draft
  try {
    const previous = localStorage.getItem(JOURNAL + draft.id)
    if (previous && (JSON.parse(previous) as Journal).updatedAt > draft.updatedAt) return
    localStorage.setItem(
      JOURNAL + draft.id,
      JSON.stringify({
        ...rest,
        photoIds: photos.map((photo) => photo.id),
        photoDetails: photos.map((photo) => ({
          id: photo.id,
          caption: photo.caption,
          captureDate: photo.captureDate,
          fingerprint: photo.fingerprint,
          capturedAt: photo.capturedAt,
          coordinates: photo.coordinates,
          perceptualHash: photo.perceptualHash,
        })),
      }),
    )
  } catch {
    throw new Error('本机存储空间不足或不可用，最新内容尚未保存。请保留文字并释放空间。')
  }
}
export async function saveLocalDraft(draft: LocalDraft, owner: WritingOwner): Promise<void> {
  journalDraft(draft, owner)
  const db = await openDatabase()
  if (!permitted(owner)) throw new Error('本机写作已退出，请重新登录。')
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    // Vue 的代理不能直接交给 IndexedDB；正文快照与 Blob 分开复制。
    const { photos, ...rest } = draft
    const store = tx.objectStore(STORE)
    const request = store.get(draft.id)
    request.onsuccess = () => {
      const previous = request.result as LocalDraft | undefined
      if (permitted(owner) && (!previous || previous.updatedAt <= draft.updatedAt)) {
        store.put({
          ...JSON.parse(JSON.stringify(rest)),
          photos: photos.map((photo) => ({
            id: photo.id,
            name: photo.name,
            file: photo.file,
            caption: photo.caption,
            captureDate: photo.captureDate,
            fingerprint: photo.fingerprint,
            capturedAt: photo.capturedAt,
            coordinates: photo.coordinates ? { ...photo.coordinates } : undefined,
            perceptualHash: photo.perceptualHash,
          })),
        })
      }
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(new Error('照片或文字未能保存在本机，请检查浏览器存储空间。'))
    tx.onabort = () => reject(new Error('本机保存被中断，请保留当前内容后重试。'))
  })
  if (permitted(owner)) announce()
}
export async function listLocalDrafts(ownerId: number): Promise<LocalDraft[]> {
  const credential = writingOwner()
  if (!credential || credential.id !== ownerId) return []
  const records = (await transaction('readonly', (store) => store.getAll())) as LocalDraft[]
  const merged = new Map(
    records.filter((item) => item.ownerId === ownerId).map((item) => [item.id, item]),
  )
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(JOURNAL)) continue
    try {
      const journal = JSON.parse(localStorage.getItem(key)!) as Journal
      const stored = merged.get(journal.id)
      if (journal.ownerId === ownerId && (!stored || journal.updatedAt >= stored.updatedAt)) {
        const { photoIds, photoDetails, ...rest } = journal
        const photos = (photoIds ?? [])
          .flatMap((id) => stored?.photos.filter((photo) => photo.id === id) ?? [])
          .map((photo) => ({
            ...photo,
            caption: photoDetails?.find((item) => item.id === photo.id)?.caption ?? photo.caption,
            captureDate:
              photoDetails?.find((item) => item.id === photo.id)?.captureDate ?? photo.captureDate,
            fingerprint:
              photoDetails?.find((item) => item.id === photo.id)?.fingerprint ?? photo.fingerprint,
            capturedAt: photoDetails?.find((item) => item.id === photo.id)?.capturedAt ?? photo.capturedAt,
            coordinates: photoDetails?.find((item) => item.id === photo.id)?.coordinates ?? photo.coordinates,
            perceptualHash: photoDetails?.find((item) => item.id === photo.id)?.perceptualHash ?? photo.perceptualHash,
          }))
        merged.set(journal.id, { ...rest, photos })
      }
    } catch {
      /* 损坏的单份日志不能阻断其余草稿恢复。 */
    }
  }
  if (!permitted(credential)) return []
  return [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt)
}
export async function removeLocalDraft(id: string, owner: WritingOwner): Promise<void> {
  if (!permitted(owner)) return
  try {
    await transaction('readwrite', (store) => store.delete(id))
  } catch {
    throw new Error('本机草稿清理未完成，请重试。')
  }
  // 照片事务成功后再移除文字日志；清理失败时仍可刷新恢复最新内容。
  if (!permitted(owner)) return
  localStorage.removeItem(JOURNAL + id)
  announce()
}
export async function clearLocalWriting(): Promise<void> {
  if (typeof localStorage === 'undefined') return
  localStorage.removeItem(OWNER)
  const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
  for (const key of keys) if (key?.startsWith(JOURNAL)) localStorage.removeItem(key)
  localStorage.setItem(LOCAL_LOGOUT_EVENT, randomUuid())
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LOCAL_LOGOUT_EVENT))
  if (typeof indexedDB !== 'undefined') await transaction('readwrite', (store) => store.clear())
  announce()
}

const editors = new Set<() => Promise<void>>()
export function registerLocalEditor(flush: () => Promise<void>): () => void {
  editors.add(flush)
  return () => editors.delete(flush)
}
export async function flushLocalEditors() {
  await Promise.all([...editors].map((flush) => flush()))
}
