import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { api, errorMessage } from '../lib/api'
import { listLocalDrafts, writingOwner, type LocalDraft } from '../lib/local-drafts'
import { otherDraftCount, oversizedPhotos, publishBlockers } from '../lib/publish-preflight'
import type { Circle, CreatePost, Media } from '../types'

export function usePublishPreflight(
  read: () => {
    content: CreatePost
    images: Media[]
    circles: Circle[]
    local?: LocalDraft
    uploading: boolean
  },
) {
  const open = ref(false),
    checking = ref(false),
    error = ref('')
  const count = ref<number>(),
    photoErrors = ref<string[]>([])
  const acceptedTitle = ref(false),
    acceptedAudience = ref(false),
    acceptedDrafts = ref(false)
  const checkedSignature = ref('')
  let request = 0
  const signature = computed(() => {
    const value = read()
    const circle = value.content.visibility === 'CIRCLE'
      ? value.circles.find((item) => item.id === value.content.circleId)
      : undefined
    return JSON.stringify([
      value.content,
      value.images.map((image) => [image.id, image.width, image.height]),
      value.local?.id,
      value.local?.remoteId,
      value.local?.photos.map((photo) => [photo.id, photo.file.size, photo.caption]),
      circle ? [circle.id, circle.name, circle.status] : null,
    ])
  })
  const blockers = computed(() => [...publishBlockers(read()), ...photoErrors.value])
  const audience = computed(() => {
    const { content, circles } = read()
    return content.visibility === 'SELF'
      ? '仅自己可见'
      : `「${circles.find((circle) => circle.id === content.circleId)?.name ?? '未选择圈子'}」的圈内成员可见`
  })
  const needsTitle = computed(() => !read().content.title.trim() && read().content.kind === 'NOTE')
  const needsAudience = computed(() => read().content.visibility === 'CIRCLE')
  const current = computed(() => checkedSignature.value === signature.value)
  const approved = computed(
    () =>
      open.value &&
      current.value &&
      !checking.value &&
      !error.value &&
      !blockers.value.length &&
      (!needsTitle.value || acceptedTitle.value) &&
      (!needsAudience.value || acceptedAudience.value) &&
      (!count.value || acceptedDrafts.value),
  )
  function invalidate() {
    ++request
    checking.value = false
    checkedSignature.value = ''
    count.value = undefined
    error.value = ''
    photoErrors.value = []
    acceptedTitle.value = acceptedAudience.value = acceptedDrafts.value = false
  }
  function reset() {
    invalidate()
    open.value = false
  }
  watch(signature, invalidate, { flush: 'sync' })
  onBeforeUnmount(reset)
  async function review() {
    if (checking.value) return
    open.value = true
    error.value = ''
    checking.value = true
    const serial = ++request,
      before = signature.value,
      value = read(),
      owner = writingOwner()
    try {
      if (!owner || !value.local || owner.id !== value.local.ownerId)
        throw new Error('写作身份已改变，请重新登录后检查。')
      const [user, cloud, local, photos] = await Promise.all([
        api.me(),
        api.drafts(),
        listLocalDrafts(owner.id),
        oversizedPhotos(value.images, value.local.photos),
      ])
      if (serial !== request || before !== signature.value) return
      const active = writingOwner()
      if (user.id !== owner.id || active?.id !== owner.id || active.grant !== owner.grant)
        throw new Error('写作身份已改变，请重新登录后检查。')
      count.value = otherDraftCount(cloud, local, value.local)
      photoErrors.value = photos
      checkedSignature.value = before
    } catch (cause) {
      if (serial === request) error.value = '发布前检查未完成：' + errorMessage(cause)
    } finally {
      if (serial === request) checking.value = false
    }
  }
  async function check(): Promise<boolean> {
    if (approved.value) return true
    if (!checking.value && (!open.value || !current.value || error.value)) await review()
    return false
  }
  return {
    open,
    checking,
    error,
    count,
    blockers,
    audience,
    needsTitle,
    needsAudience,
    acceptedTitle,
    acceptedAudience,
    acceptedDrafts,
    current,
    approved,
    review,
    check,
    reset,
  }
}
