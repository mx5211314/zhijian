import type { Circle, CreatePost, Draft, Media } from '../types'
import { needsSync, type LocalDraft, type PendingPhoto } from './local-drafts'
import { inspectImage, MAX_EDGE, MAX_PIXELS, MAX_UPLOAD_BYTES } from './image-upload'

// 与服务端上传像素上限保持一致；原图导入仍可在 4000 万像素内先压缩。
const MAX_PUBLISH_PIXELS = 25_000_000

export function publishBlockers(input: {
  content: CreatePost
  circles: Pick<Circle, 'id' | 'status'>[]
  uploading: boolean
}): string[] {
  const { content, circles, uploading } = input
  const problems: string[] = []
  if (content.visibility === 'CIRCLE') {
    if (!Number.isSafeInteger(content.circleId) || Number(content.circleId) <= 0)
      problems.push('尚未选择圈子，请选择圈子或改为仅自己可见。')
    else if (
      !circles.some((circle) => circle.id === content.circleId && circle.status === 'ACTIVE')
    )
      problems.push('所选圈子已不可用或已归档，请重新选择或改为仅自己可见。')
  }
  if (!content.body.trim()) problems.push('正文还没有填写，先写一点想留下来的内容吧。')
  if (content.kind === 'MEMORY' && !content.title.trim())
    problems.push('共同记录需要标题，请给这段回忆起个名字。')
  if (uploading) problems.push('还有图片正在处理或上传，请等待完成后再发布。')
  if (content.linkUrl.trim()) {
    try {
      const url = new URL(content.linkUrl)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
        throw new Error()
    } catch {
      problems.push('链接地址格式不正确，请填写有效的 HTTP 或 HTTPS 地址。')
    }
  }
  return problems
}

export async function oversizedPhotos(images: Media[], photos: PendingPhoto[]): Promise<string[]> {
  const problems: string[] = []
  const oversized = (width: number, height: number) =>
    width > MAX_EDGE || height > MAX_EDGE || width * height > MAX_PIXELS
  if (images.some((image) => oversized(image.width, image.height)))
    problems.push('有图片超过 4000 万像素或单边 16384px，请移除后缩小重选。')
  for (const photo of photos) {
    if (photo.file.size > MAX_UPLOAD_BYTES) {
      problems.push(`「${photo.name}」处理后仍超过 8 MB，请移除后缩小重选。`)
      continue
    }
    try {
      const info = inspectImage(new Uint8Array(await photo.file.arrayBuffer()))
      if (info.width * info.height > MAX_PUBLISH_PIXELS)
        problems.push(`「${photo.name}」处理后仍超过 2500 万像素，请移除后缩小重选。`)
    } catch (cause) {
      problems.push(
        `「${photo.name}」无法发布：${cause instanceof Error ? cause.message : '图片无效，请重新选择。'}`,
      )
    }
  }
  return problems
}

/** 同一云端草稿的本机副本只计一次，当前草稿与空白本机编辑器不计入。 */
export function otherDraftCount(
  cloud: Pick<Draft, 'id'>[],
  local: LocalDraft[],
  current: Pick<LocalDraft, 'id' | 'mode' | 'remoteId' | 'ownerId'>,
): number {
  const keys = new Set(
    cloud
      .filter((draft) => current.mode === 'edit' || draft.id !== current.remoteId)
      .map((draft) => `draft:${draft.id}`),
  )
  for (const draft of local) {
    if (draft.ownerId !== current.ownerId || draft.id === current.id || !needsSync(draft)) continue
    if (
      draft.mode === current.mode &&
      draft.remoteId !== undefined &&
      draft.remoteId === current.remoteId
    )
      continue
    // 新建草稿同步后 mode 仍可能为 new，按远端 ID 识别同一份草稿。
    if (
      current.mode !== 'edit' &&
      draft.mode !== 'edit' &&
      draft.remoteId === current.remoteId &&
      draft.remoteId !== undefined
    )
      continue
    keys.add(
      draft.remoteId
        ? `${draft.mode === 'edit' ? 'post' : 'draft'}:${draft.remoteId}`
        : `local:${draft.id}`,
    )
  }
  return keys.size
}
