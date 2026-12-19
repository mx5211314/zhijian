<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  CalendarDays,
  Flag,
  Heart,
  History,
  ImagePlus,
  Link2,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  MessageCircle,
  Pencil,
  Send,
  Share2,
  Trash2,
  UserRoundX,
  Users,
  X,
} from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import DetailText from './DetailText.vue'
import StoryMoreMenu from './StoryMoreMenu.vue'
import StoryPhoto from './StoryPhoto.vue'
import { lockDetailBackground, revealDetailElement } from '../lib/post-detail'
import { useStoryReadingMemory } from '../composables/use-story-reading-memory'
import { waitForNotificationTarget } from '../lib/notification-navigation'
import PhotoOrganizer from './PhotoOrganizer.vue'
import UndoNotices from './UndoNotices.vue'
import { mediaCaptions } from '../lib/content-organization'
import RecordHistoryPanel from './RecordHistoryPanel.vue'
import CircleFiles from './CircleFiles.vue'
import Avatar from './Avatar.vue'
import MentionPicker from './MentionPicker.vue'
import MentionTags from './MentionTags.vue'
import PinButton from './PinButton.vue'
import VoiceMemoSection from './VoiceMemoSection.vue'
import { commentThreads } from '../lib/circle-interactions'
import { useSpaceStore } from '../stores/space'
import { useAuthStore } from '../stores/auth'
import { useHomepageStore } from '../stores/homepage'
import { useConfirmationStore } from '../stores/confirmation'
import { useUndoStore } from '../stores/undo'
import { api, errorMessage } from '../lib/api'
import { IMAGE_ACCEPT } from '../lib/image-upload'
import { fullDate, relativeDate, safeExternalUrl } from '../lib/format'
import { storyPhotos } from '../lib/photos'
import { recordProtection, recordTime } from '../lib/record-protection'
import type { Comment, Contribution, Media, PostDetail, VoiceMemo } from '../types'
const space = useSpaceStore()
const historyOpen = ref(false)
const historyBusy = ref(false)
const busyVoices = ref(new Set<string>()), voiceMemos = ref<VoiceMemo[]>([]), voiceError = ref(''), voiceLoading = ref(false)
const dirtyVoices = ref(new Set<string>())
function setVoiceDirty(key: string, value: boolean) { const next = new Set(dirtyVoices.value); if (value) next.add(key); else next.delete(key); dirtyVoices.value = next }
const voiceBusy = computed(() => busyVoices.value.size > 0)
function setVoiceBusy(key: string, value: boolean) { const next = new Set(busyVoices.value); if (value) next.add(key); else next.delete(key); busyVoices.value = next }
const auth = useAuthStore()
const homepage = useHomepageStore()
const confirmation = useConfirmationStore()
const undo = useUndoStore()
const detail = ref<PostDetail>(),
  error = ref(''),
  loading = ref(false),
  busy = ref(false),
  text = ref('')
const mode = ref<'comment' | 'contribution'>('comment')
const mentionUserIds = ref<number[]>([]), editMentions = ref<number[]>([]), replyTo = ref<Comment>()
const expandedThreads = ref(new Set<number>()), focused = ref(''), story = ref<HTMLElement>(), replyInput = ref<HTMLTextAreaElement>()
const scrollBody = ref<HTMLElement>(), targetMessage = ref('')
const { originLabel, expandedTexts, rememberExpandedText } = useStoryReadingMemory(space, detail, scrollBody, () => !!auth.user && !auth.contentHidden, expandedThreads)
const notificationReadError = ref(''), notificationReading = ref(false)
let targetController: AbortController | undefined
let locatedTarget: typeof space.postTarget
let readElement: HTMLElement | undefined
watch([() => space.postId, () => space.postTarget, () => auth.user?.id, () => auth.contentHidden], () => {
  targetController?.abort()
  locatedTarget = undefined
  readElement = undefined
  notificationReadError.value = ''
  notificationReading.value = false
}, { flush: 'sync' })
async function confirmNotificationRead() {
  const target = space.postTarget, element = readElement, container = scrollBody.value, userId = auth.user?.id
  if (!target?.notificationId || target.read || !element || !container || !userId || auth.contentHidden || notificationReading.value) return
  targetController?.abort()
  const controller = new AbortController()
  targetController = controller
  notificationReading.value = true
  notificationReadError.value = ''
  try {
    await nextTick()
    if (controller.signal.aborted || space.postTarget !== target || space.postId !== target.postId || auth.user?.id !== userId || auth.contentHidden) return
    // 重试按钮可能位于滚动区顶部，先重新显示目标，再确认实际可见。
    revealDetailElement(container, element)
    if (!(await waitForNotificationTarget(container, element, controller.signal)) || controller.signal.aborted ||
      space.postTarget !== target || space.postId !== target.postId || auth.user?.id !== userId || auth.contentHidden) return
    await api.readNotification(target.notificationId, controller.signal)
    if (!controller.signal.aborted && auth.user?.id === userId && !auth.contentHidden) {
      if (target.notification) space.markResponseRead(target.notification)
      else space.markResponsesRead([target.notificationId])
      target.read = true
    }
  } catch (cause) {
    if (!controller.signal.aborted) notificationReadError.value = '内容已打开，已读状态暂未保存：' + errorMessage(cause)
  } finally {
    if (targetController === controller) notificationReading.value = false
  }
}
let releaseBackground: (() => void) | undefined
let backgroundVersion = 0
watch(() => !!space.postId, async open => {
  const version = ++backgroundVersion
  if (open) releaseBackground ??= lockDetailBackground()
  else {
    await nextTick()
    if (version !== backgroundVersion) return
    releaseBackground?.()
    releaseBackground = undefined
  }
}, { flush: 'sync', immediate: true })
const threads = computed(() => commentThreads(detail.value?.comments ?? []))
function threadRows(thread: ReturnType<typeof commentThreads>[number]) { return [...(thread.root ? [thread.root] : []), ...(expandedThreads.value.has(thread.id) ? thread.replies : [])] }
function toggleThread(id: number) { const next = new Set(expandedThreads.value); if (next.has(id)) next.delete(id); else next.add(id); expandedThreads.value = next }
async function focusComposer(nextMode: 'comment' | 'contribution', comment?: Comment) {
  if (!detail.value?.post.canInteract || busy.value || uploading.value) return
  const postId = detail.value.post.id
  mode.value = nextMode
  await nextTick()
  if (space.postId !== postId) return
  replyTo.value = comment
  await nextTick()
  if (space.postId === postId) revealDetailElement(scrollBody.value, replyInput.value)
}
function startReply(comment: Comment) { void focusComposer('comment', comment) }
watch(mode, () => { replyTo.value = undefined; mentionUserIds.value = [] })
watch([detail, () => space.postTarget], async () => {
  const target = space.postTarget
  if (!detail.value || !target || target.postId !== detail.value.post.id || locatedTarget === target) return
  locatedTarget = target
  historyOpen.value = false
  targetMessage.value = ''
  if (target.type === 'COMMENT' && target.id) {
    const comment = detail.value.comments.find(comment => comment.id === target.id)
    if (comment?.threadRootId) expandedThreads.value = new Set([...expandedThreads.value, comment.threadRootId])
  }
  focused.value = target.type === 'PHOTO'
    ? (target.id ? 'story-contribution-' + target.id : 'story-post')
    : target.type === 'POST' || !target.id ? 'story-post' : 'story-' + target.type.toLowerCase() + '-' + target.id
  await nextTick()
  if (!detail.value || detail.value.post.id !== target.postId || space.postId !== target.postId || space.postTarget !== target) return
  const element = target.type === 'PHOTO'
    ? Array.from(story.value?.querySelectorAll<HTMLElement>('[data-story-photo-id]') ?? []).find(item => item.dataset.storyPhotoId === target.photoId)
    : focused.value ? story.value?.querySelector<HTMLElement>('#' + focused.value) : undefined
  if (element) {
    revealDetailElement(scrollBody.value, element)
    readElement = element
    void confirmNotificationRead()
  }
  else if (target.id || target.type === 'PHOTO') { focused.value = ''; targetMessage.value = '这条互动或照片已删除或暂时不可见，下面显示你仍可查看的内容。' }
})
const images = ref<Media[]>([]),
  input = ref<HTMLInputElement>(),
  uploading = ref(false)
const editing = ref<{ kind: 'comment' | 'contribution'; id: number; revision: number }>(),
  editBody = ref(''),
  editImages = ref<Media[]>([]),
  editInput = ref<HTMLInputElement>()
const external = computed(() => safeExternalUrl(detail.value?.post.linkUrl ?? ''))
const photos = computed(() => (detail.value ? storyPhotos(detail.value) : []))
let request = 0
const retryKey = ref(0)
onBeforeUnmount(() => { request++; voiceRequest++; backgroundVersion++; targetController?.abort(); releaseBackground?.() })
let voiceRequest = 0
async function refreshVoiceMemos() {
  const postId = detail.value?.post.id, userId = auth.user?.id, serial = ++voiceRequest
  if (!postId || !userId || detail.value?.post.kind !== 'MEMORY' || detail.value.post.visibility !== 'CIRCLE' || !detail.value.post.circleId) return
  voiceError.value = ''
  voiceLoading.value = true
  try {
    const items = await api.voiceMemos(postId)
    if (serial === voiceRequest && space.postId === postId && auth.user?.id === userId && !auth.contentHidden) voiceMemos.value = items
  } catch (cause) {
    if (serial !== voiceRequest || space.postId !== postId || auth.user?.id !== userId || auth.contentHidden) return
    voiceMemos.value = []
    voiceError.value = errorMessage(cause)
  } finally {
    if (serial === voiceRequest) voiceLoading.value = false
  }
}
watch(
  [() => space.postId, () => auth.user?.id, () => auth.contentHidden, retryKey],
  async ([id, userId, hidden]) => {
    const serial = ++request
    voiceRequest++; voiceMemos.value = []; voiceError.value = ''; busyVoices.value = new Set(); dirtyVoices.value = new Set(); voiceLoading.value = false
    detail.value = undefined
    historyOpen.value = false
    text.value = ''
    images.value = []
    editing.value = undefined
    editBody.value = ''
    editImages.value = []
    mentionUserIds.value = []; editMentions.value = []; replyTo.value = undefined
    expandedThreads.value = new Set(); focused.value = ''; targetMessage.value = ''
    locatedTarget = undefined
    error.value = ''
    loading.value = !!id
    if (!id || !userId || hidden) { loading.value = false; space.postTarget = undefined; return }
    try {
      const data = await api.post(id)
      if (serial === request && auth.user?.id === userId && !auth.contentHidden) {
        detail.value = data
        void homepage.record(id)
        mode.value = data.post.kind === 'MEMORY' ? 'contribution' : 'comment'
        if (data.post.kind === 'MEMORY' && data.post.visibility === 'CIRCLE' && data.post.circleId) void refreshVoiceMemos()
      }
    } catch (e) {
      if (serial === request) error.value = errorMessage(e)
    } finally {
      if (serial === request) loading.value = false
    }
  },
  { immediate: true, flush: 'sync' },
)
async function submit() {
  if (!detail.value?.post.canInteract || !text.value.trim() || busy.value || uploading.value) return
  busy.value = true
  error.value = ''
  try {
    detail.value =
      mode.value === 'contribution'
        ? await api.contribute(
            detail.value.post.id,
            text.value,
            images.value.map((i) => i.id),
            mentionUserIds.value,
            mediaCaptions(images.value),
          )
        : await api.comment(detail.value.post.id, text.value, replyTo.value?.id, mentionUserIds.value)
    if (replyTo.value) expandedThreads.value = new Set([...expandedThreads.value, replyTo.value.threadRootId ?? replyTo.value.id])
    text.value = ''
    images.value = []
    mentionUserIds.value = []; replyTo.value = undefined
    await space.changed(detail.value.post)
    space.message(mode.value === 'contribution' ? '你的那一段，也被好好留下来了。' : '留言已送达')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function upload(event: Event) {
  const target = event.target as HTMLInputElement
  const files = Array.from(target.files ?? [])
  target.value = ''
  if (busy.value || uploading.value || !files.length) return
  if (files.length + images.value.length > 6) {
    error.value = '最多补充 6 张照片'
    return
  }
  uploading.value = true
  error.value = ''
  const failures: string[] = []
  try {
    for (const file of files) {
      try {
        images.value.push(await api.upload(file))
      } catch (cause) {
        failures.push(errorMessage(cause))
      }
    }
    error.value = failures.join('\n')
  } finally {
    uploading.value = false
  }
}
async function remove(type: 'comment' | 'contribution', id: number) {
  if (!detail.value || busy.value || uploading.value) return
  const postId = detail.value.post.id
  const label = type === 'comment' ? '评论' : '补充'
  const ownerId = auth.user?.id
  if (
    !(await confirmation.ask({
      title: '删除这段' + label + '？',
      message:
        type === 'comment'
          ? '删除后这条评论无法恢复。'
          : detail.value.contributions.find((item) => item.id === id)?.author.id === auth.user?.id
            ? '补充和照片将移入回收站，30 天内可在“我的空间 → 删除回收站”恢复。'
            : '补充将作为管理删除，保留 30 天后清理。原作者不能自行恢复。',
      confirmLabel: '删除' + label,
      tone: 'danger',
    }))
  )
    return
  if (busy.value || uploading.value || detail.value?.post.id !== postId || auth.user?.id !== ownerId) return
  busy.value = true
  try {
    if (type === 'comment') await api.deleteComment(postId, id)
    else {
      const receipt = await api.deleteContribution(postId, id)
      if (ownerId && auth.user?.id === ownerId && !auth.contentHidden) undo.offer({
        key: 'deletion:' + receipt.deletionId, ownerId, text: '补充已移入回收站',
        expiresAt: Date.parse(receipt.undoUntil),
        undo: async () => {
          await recordProtection.undoDeletion(receipt.deletionId)
          if (auth.user?.id !== ownerId || auth.contentHidden) return
          await space.changed()
          if (space.postId !== postId) return
          const restored = await api.post(postId)
          if (space.postId === postId && auth.user?.id === ownerId && !auth.contentHidden) detail.value = restored
        },
      })
    }
    if (auth.user?.id !== ownerId || auth.contentHidden) return
    const updated = await api.post(postId)
    if (detail.value?.post.id === postId) detail.value = updated
    await space.changed(updated.post)
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
function startEdit(item: Comment | Contribution, kind: 'comment' | 'contribution') {
  editing.value = { kind, id: item.id, revision: item.revision }
  editBody.value = item.body
  editMentions.value = item.mentions?.map(person => person.id) ?? []
  editImages.value = kind === 'contribution' ? [...(item as Contribution).images] : []
  error.value = ''
}
function isEditing(kind: 'comment' | 'contribution', id: number) {
  return editing.value?.kind === kind && editing.value.id === id
}
async function blockAuthor(userId: number, displayName: string) {
  if (busy.value || userId === auth.user?.id) return
  if (
    !(await confirmation.ask({
      title: '屏蔽「' + displayName + '」？',
      message: '你们的内容将互不可见，但不会退出共同圈子。之后可以在社区安全中解除。',
      confirmLabel: '屏蔽账号',
      tone: 'danger',
    }))
  )
    return
  if (busy.value) return
  busy.value = true
  try {
    await api.block(userId)
    space.postId = undefined
    await space.changed()
    space.message('已屏蔽该账号；可在“社区安全”中解除。')
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function uploadEdit(event: Event) {
  const target = event.target as HTMLInputElement,
    files = Array.from(target.files ?? [])
  target.value = ''
  if (busy.value || uploading.value || !files.length) return
  if (files.length + editImages.value.length > 6) {
    error.value = '最多保留 6 张补充照片'
    return
  }
  uploading.value = true
  error.value = ''
  const failures: string[] = []
  try {
    for (const file of files) {
      try {
        editImages.value.push(await api.upload(file))
      } catch (cause) {
        failures.push(errorMessage(cause))
      }
    }
    error.value = failures.join('\n')
  } finally {
    uploading.value = false
  }
}
async function saveEdit() {
  if (!editing.value || !detail.value?.post.canInteract || busy.value || uploading.value) return
  if (!editBody.value.trim()) {
    error.value = '内容不能为空'
    return
  }
  busy.value = true
  error.value = ''
  try {
    const current = editing.value
    detail.value =
      current.kind === 'comment'
        ? await api.editComment(detail.value.post.id, current.id, editBody.value, current.revision, editMentions.value)
        : await api.editContribution(
            detail.value.post.id,
            current.id,
            editBody.value,
            current.revision,
            editImages.value.map((image) => image.id),
            editMentions.value,
            mediaCaptions(editImages.value),
          )
    editing.value = undefined
    editImages.value = []
    await space.changed(detail.value.post)
    space.message('已保存修改，原作者和发布日期保留。')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function closeDetail() {
  if (busy.value || uploading.value || historyBusy.value || voiceBusy.value) return
  const id = space.postId
  if (dirtyVoices.value.size && !await confirmation.ask({ title: '语音还没有保存', message: '关闭后，这段尚未保存的语音会被丢弃。', confirmLabel: '放弃语音并关闭', cancelLabel: '继续试听' })) return
  if (space.postId === id && !busy.value && !uploading.value && !voiceBusy.value) space.postId = undefined
}
</script>
<template>
  <BaseModal
    class="post-detail-modal"
    mobile-full-screen
    :open="!!space.postId"
    :title="detail?.post.kind === 'MEMORY' ? '把回忆，一起写完整' : '小小日常'"
    wide
    :busy="busy || uploading || historyBusy || voiceBusy"
    @close="closeDetail"
    ><UndoNotices />
    <div ref="scrollBody" class="post-detail-scroll" data-testid="post-detail-scroll"><div :aria-busy="loading" role="status" v-if="loading" class="loading">
      <LoaderCircle :size="20" class="spinner" />正在翻开这段故事…
    </div>
    <p v-if="detail && originLabel" class="post-detail-target-message mb-4" data-testid="story-origin">{{ originLabel }}</p>
    <p v-if="error" class="error-text mb-4" role="alert">{{ error }}</p>
    <p v-if="targetMessage" class="post-detail-target-message mb-4" role="status">{{ targetMessage }}</p>
    <div v-if="notificationReadError" class="mb-4" role="alert">
      <p class="error-text">{{ notificationReadError }}</p>
      <button type="button" class="button mt-2" :disabled="notificationReading" @click="confirmNotificationRead">重试保存已读状态</button>
    </div>
    <button v-if="error && !detail" type="button" class="button mb-4" :disabled="loading" @click="retryKey++">重试加载记录</button>
    <p :aria-busy="uploading" v-if="uploading" class="field-hint mb-4" role="status" aria-live="polite">
      正在处理并上传照片，请稍候…
    </p>
    <RecordHistoryPanel
      v-if="detail && historyOpen"
      :post-id="detail.post.id"
      @busy="historyBusy = $event"
      @close="historyOpen = false"
      @restored="
        async (updated) => {
          detail = updated
          await space.changed(updated.post)
          space.message('已恢复为新版本')
        }
      "
    />
    <div v-if="detail && !historyOpen" ref="story"
      ><div class="post-author post-detail-author">
        <Avatar :user="detail.post.author" :size="38" />
        <div class="post-identity">
          <div class="post-name">{{ detail.post.author.displayName }}</div>
          <div class="post-meta">
            {{ relativeDate(detail.post.createdAt) }}<span>·</span><LockKeyhole :size="10" />{{
              detail.post.circleName
            }}
          </div>
        </div>
        <div class="post-detail-controls">
        <span v-if="detail.post.kind === 'MEMORY'" class="memory-tag"><Users :size="11" />共同回忆</span>
        <StoryMoreMenu label="记录详情更多操作">
        <p v-if="detail.post.updatedAt && detail.post.updatedAt !== detail.post.createdAt" class="field-hint px-2 py-1">最近修改：{{ recordTime(detail.post.updatedAt) }}</p>
        <button type="button" class="post-more-action" :disabled="busy || uploading || !!editing" @click="historyOpen = true"><History :size="14" />修改历史</button>
        <PinButton :post="detail.post" show-label @update="detail.post = $event" />
        <button
          v-if="detail.post.kind === 'NOTE' && detail.post.author.id === auth.user?.id"
          type="button" class="post-more-action"
          @click="space.openPublication(detail.post.id)"
        >
          <Share2 :size="14" />创建公开链接
        </button>
        <button
          v-if="detail.post.author.id !== auth.user?.id"
          type="button" class="post-more-action"
          :aria-label="'举报来自' + detail.post.author.displayName + '的记录'"
          @click="space.openSafetyReport('POST', detail.post.id)"
        >
          <Flag :size="14" />举报记录</button
        ><button
          v-if="detail.post.author.id !== auth.user?.id"
          type="button" class="post-more-action"
          :aria-label="'屏蔽' + detail.post.author.displayName"
          @click="blockAuthor(detail.post.author.id, detail.post.author.displayName)"
        >
          <UserRoundX :size="14" />屏蔽作者
        </button>
        </StoryMoreMenu>
        </div>
      </div>
      <input
        ref="editInput"
        type="file"
        class="hidden"
        :accept="IMAGE_ACCEPT"
        multiple
        @change="uploadEdit"
      />
      <section id="story-post" tabindex="-1" class="story-intro mt-4" aria-label="正文" :class="{ 'interaction-highlight': focused === 'story-post' }">
        <span v-if="detail.post.pinPosition != null" class="pin-badge mb-2">置顶</span>
        <h3 v-if="detail.post.title" class="text-[22px] text-[var(--theme-ink)] font-medium wrap-anywhere">
          {{ detail.post.title }}
        </h3>
        <div
          class="post-location flex-wrap gap-x-3 gap-y-2"
          v-if="detail.post.location || detail.post.occurredOn || detail.post.timeLabel"
        >
          <span
            v-if="detail.post.occurredOn || detail.post.timeLabel"
            class="flex items-start gap-1 min-w-0"
          >
            <CalendarDays :size="12" class="shrink-0 mt-0.5" />
            <span class="wrap-anywhere">
              发生于
              <time v-if="detail.post.occurredOn" :datetime="detail.post.occurredOn">{{
                fullDate(detail.post.occurredOn)
              }}</time>
              <template v-if="detail.post.timeLabel"
                >{{ detail.post.occurredOn ? ' · ' : '' }}{{ detail.post.timeLabel }}</template
              >
            </span>
          </span>
          <span v-if="detail.post.location" class="flex items-start gap-1 min-w-0 wrap-anywhere">
            <MapPin :size="12" class="shrink-0 mt-0.5" />{{ detail.post.location }}
          </span>
        </div>
        <div class="detail-copy mt-3"><p id="story-post-text" class="post-text">{{ detail.post.body }}</p></div>
        <MentionTags :mentions="detail.post.mentions" />
      </section>
      <section v-if="detail.post.images.length" class="story-section mt-7" aria-labelledby="story-photos-heading">
        <h3 id="story-photos-heading" class="detail-section-title">照片 <span class="field-hint">{{ detail.post.images.length }} 张</span></h3>
        <p class="field-hint mb-2 wrap-anywhere">{{ detail.post.author.displayName }} 上传的照片</p>
        <div class="detail-photos" :class="{ single: detail.post.images.length === 1 }">
          <StoryPhoto
            v-for="(image, i) in detail.post.images"
            :key="image.id"
            :image="image"
            :priority="i === 0"
            :disabled="busy || uploading"
            :label="
              '查看主记录照片 ' + (i + 1) + '，' + detail.post.author.displayName + '上传'
            "
            @open="space.openPhotos(photos, image.id)"
          />
        </div>
      </section>
      <template v-if="detail.post.kind === 'MEMORY' && detail.post.visibility === 'CIRCLE' && detail.post.circleId">
        <p :aria-busy="voiceLoading" v-if="voiceLoading" class="field-hint mt-3" role="status">正在加载语音手记…</p>
        <p v-if="voiceError" class="error-text mt-3" role="alert">{{ voiceError }} <button class="text-link" type="button" @click="refreshVoiceMemos">重试加载语音</button></p>
        <VoiceMemoSection v-else :key="'voice-post-' + detail.post.id" :post-id="detail.post.id" :memos="voiceMemos"
          collapse-empty :can-record="!voiceLoading && detail.post.author.id === auth.user?.id && detail.post.canInteract"
          @busy="setVoiceBusy('post', $event)" @dirty="setVoiceDirty('post', $event)" @refresh="refreshVoiceMemos" />
      </template>
      <a
        v-if="external"
        :href="external"
        target="_blank"
        rel="noopener noreferrer"
        class="text-link mt-3 break-all"
        ><Link2 :size="14" />{{ external }}</a
      >
      <CircleFiles v-if="detail.post.circleId" :key="'files-' + detail.post.id" :circle-id="detail.post.circleId" :post-id="detail.post.id" :archived="!detail.post.canInteract" compact collapse-empty />
      <section
        v-if="detail.post.kind === 'MEMORY'"
        class="story-section mt-7"
        aria-labelledby="story-perspectives"
      >
        <div class="section-heading">
          <h3 id="story-perspectives" class="text-sm font-medium flex items-center gap-2">
            <Users :size="15" />朋友的另一段记忆
          </h3>
          <span class="field-hint">{{ detail.contributions.length }} 段补充</span>
        </div>
        <p v-if="detail.contributions.length" class="field-hint mb-3">
          每个人留下的是自己的那一段。
        </p>
        <p v-if="!detail.contributions.length" class="field-hint my-4">
          故事刚刚开始，等朋友来补上他们的视角。
        </p>
        <div
          v-for="contribution in detail.contributions"
          :key="contribution.id"
          :id="'story-contribution-' + contribution.id"
          tabindex="-1"
          :class="{ 'interaction-highlight': focused === 'story-contribution-' + contribution.id }"
          class="contribution-item"
        >
          <div class="flex items-center gap-2 flex-wrap">
            <Avatar :user="contribution.author" :size="29" /><span
              class="text-[13px] font-medium text-[var(--theme-ink)]"
              >{{ contribution.author.displayName }}</span
            ><span class="text-[12px] text-[var(--theme-muted)]"
              >{{ relativeDate(contribution.createdAt)
              }}<span v-if="contribution.updatedAt"> · 已编辑</span></span
            >
            <StoryMoreMenu v-if="contribution.author.id !== auth.user?.id || contribution.canEdit || contribution.canDelete" :label="contribution.author.displayName + '的补充更多操作'">
            <button
              v-if="contribution.author.id !== auth.user?.id"
              type="button" class="post-more-action"
              :aria-label="'举报来自' + contribution.author.displayName + '的补充'"
              @click="space.openSafetyReport('CONTRIBUTION', contribution.id)"
            >
              <Flag :size="14" />举报补充
            </button>
            <button
              v-if="contribution.author.id !== auth.user?.id"
              type="button" class="post-more-action"
              :aria-label="'屏蔽' + contribution.author.displayName"
              @click="blockAuthor(contribution.author.id, contribution.author.displayName)"
            >
              <UserRoundX :size="14" />屏蔽作者
            </button>
            <button
              v-if="contribution.canEdit && !isEditing('contribution', contribution.id)"
              type="button" class="post-more-action"
              aria-label="编辑补充"
              :disabled="busy || uploading"
              @click="startEdit(contribution, 'contribution')"
            >
              <Pencil :size="14" />编辑补充</button
            ><button
              v-if="contribution.canDelete"
              type="button" class="post-more-action post-more-danger"
              aria-label="删除补充"
              :disabled="busy"
              @click="remove('contribution', contribution.id)"
            >
              <Trash2 :size="14" />删除补充
            </button>
            </StoryMoreMenu>
          </div>
          <form :aria-busy="busy || uploading || loading"
            v-if="isEditing('contribution', contribution.id)"
            class="mt-3 space-y-3"
            @submit.prevent="saveEdit"
          >
            <textarea
              v-model="editBody"
              aria-label="补充正文"
              class="input !min-h-24"
              maxlength="5000"
              required
              @keydown.ctrl.enter.prevent="saveEdit"
              @keydown.meta.enter.prevent="saveEdit"
            />
            <MentionPicker v-model="editMentions" :circle-id="detail.post.circleId" :disabled="busy || uploading" />
            <PhotoOrganizer v-model="editImages" :context-key="space.postId + ':' + editing?.id" :disabled="busy || uploading" alt="补充照片" remove-label="移除补充照片" />
            <div class="flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                class="button button-small"
                :disabled="busy || uploading"
                @click="editing = undefined"
              >
                取消</button
              ><button
                type="button"
                class="button button-small"
                :disabled="busy || uploading || editImages.length >= 6"
                @click="editInput?.click()"
              >
                <ImagePlus :size="13" />管理照片</button
              ><button
                class="button button-primary button-small"
                type="submit"
                :disabled="busy || uploading"
              >
                保存补充
              </button>
            </div>
          </form>
          <DetailText v-else :id="'story-contribution-' + contribution.id + '-text'" class="mt-3" :text="contribution.body" :label="'补充 ' + contribution.id" :force-expanded="focused === 'story-contribution-' + contribution.id" :expanded="expandedTexts.has('story-contribution-' + contribution.id + '-text')" @update:expanded="rememberExpandedText('story-contribution-' + contribution.id + '-text', $event)" />
          <MentionTags v-if="!isEditing('contribution', contribution.id)" :mentions="contribution.mentions" />
          <VoiceMemoSection
            v-if="detail.post.visibility === 'CIRCLE' && detail.post.circleId && !voiceError && !isEditing('contribution', contribution.id)"
            :key="'voice-contribution-' + contribution.id"
            :post-id="detail.post.id"
            :contribution-id="contribution.id"
            :memos="voiceMemos"
            collapse-empty
            :can-record="!voiceLoading && contribution.author.id === auth.user?.id && detail.post.canInteract"
            @busy="setVoiceBusy('contribution-' + contribution.id, $event)"
            @dirty="setVoiceDirty('contribution-' + contribution.id, $event)"
            @refresh="refreshVoiceMemos"
          />
          <div
            class="detail-photos mt-3"
            :class="{ single: contribution.images.length === 1 }"
            v-if="contribution.images.length && !isEditing('contribution', contribution.id)"
          >
            <StoryPhoto
              v-for="(image, i) in contribution.images"
              :key="image.id"
              :image="image"
              :disabled="busy || uploading"
              :label="
                '查看补充照片 ' + (i + 1) + '，' + contribution.author.displayName + '上传'
              "
              @open="space.openPhotos(photos, image.id)"
            />
          </div>
        </div>
      </section>
      <section class="story-section mt-5" aria-labelledby="story-comments">
        <h3 id="story-comments" class="text-sm font-medium flex items-center gap-2">
          <MessageCircle :size="15" />聊聊这件小事<span class="text-[12px] text-[var(--theme-muted)]">{{
            detail.comments.length
          }}</span>
        </h3>
        <div v-for="thread in threads" :key="thread.id" class="comment-thread">
        <p v-if="!thread.root" class="field-hint mt-3">原评论已删除或不可见</p>
        <div v-for="comment in threadRows(thread)" :key="comment.id" :id="'story-comment-' + comment.id" tabindex="-1" class="reply-item" :class="{ 'thread-reply': !!comment.threadRootId, 'interaction-highlight': focused === 'story-comment-' + comment.id }">
          <Avatar :user="comment.author" :size="30" />
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-[13px] font-medium text-[var(--theme-ink)]">{{ comment.author.displayName }}</span
              ><span class="text-[12px] text-[var(--theme-muted)]"
                >{{ relativeDate(comment.createdAt)
                }}<span v-if="comment.updatedAt"> · 已编辑</span></span
              >
            </div>
            <form :aria-busy="busy"
              v-if="isEditing('comment', comment.id)"
              class="mt-2 space-y-2"
              @submit.prevent="saveEdit"
            >
              <textarea
                v-model="editBody"
                aria-label="评论正文"
                class="input !min-h-20"
                maxlength="2000"
                required
                @keydown.ctrl.enter.prevent="saveEdit"
                @keydown.meta.enter.prevent="saveEdit"
              />
              <MentionPicker v-model="editMentions" :circle-id="detail.post.circleId" :disabled="busy" />
              <div class="flex flex-wrap justify-end gap-2">
                <button
                  class="button button-small"
                  type="button"
                  :disabled="busy"
                  @click="editing = undefined"
                >
                  取消
                </button>
                <button class="button button-primary button-small" type="submit" :disabled="busy">
                  保存评论
                </button>
              </div>
            </form>
            <template v-else><p v-if="comment.replyToCommentId" class="reply-target">回复 {{ comment.replyToAuthor?.displayName ?? '原评论已删除或不可见' }}</p><DetailText :id="'story-comment-' + comment.id + '-text'" :text="comment.body" :label="'评论 ' + comment.id" :force-expanded="focused === 'story-comment-' + comment.id" :expanded="expandedTexts.has('story-comment-' + comment.id + '-text')" @update:expanded="rememberExpandedText('story-comment-' + comment.id + '-text', $event)" /><MentionTags :mentions="comment.mentions" /><button v-if="detail.post.canInteract" class="text-link mt-2" type="button" :disabled="busy || uploading" :aria-label="'回复' + comment.author.displayName + '的评论'" @click="startReply(comment)">回复</button></template>
          </div>
          <StoryMoreMenu v-if="comment.author.id !== auth.user?.id || comment.canEdit || comment.canDelete" :label="comment.author.displayName + '的评论更多操作'">
          <button
            v-if="comment.author.id !== auth.user?.id"
            type="button" class="post-more-action"
            :aria-label="'举报来自' + comment.author.displayName + '的评论'"
            @click="space.openSafetyReport('COMMENT', comment.id)"
          >
            <Flag :size="14" />举报评论
          </button>
          <button
            v-if="comment.author.id !== auth.user?.id"
            type="button" class="post-more-action"
            :aria-label="'屏蔽' + comment.author.displayName"
            @click="blockAuthor(comment.author.id, comment.author.displayName)"
          >
            <UserRoundX :size="14" />屏蔽作者
          </button>
          <button
            v-if="comment.canEdit && !isEditing('comment', comment.id)"
            type="button" class="post-more-action"
            aria-label="编辑评论"
            :disabled="busy || uploading"
            @click="startEdit(comment, 'comment')"
          >
            <Pencil :size="14" />编辑评论
          </button>
          <button
            v-if="comment.canDelete"
            type="button" class="post-more-action post-more-danger"
            aria-label="删除评论"
            :disabled="busy"
            @click="remove('comment', comment.id)"
          >
            <Trash2 :size="14" />删除评论
          </button>
          </StoryMoreMenu>
        </div>
        <button v-if="thread.replies.length" type="button" class="text-link thread-toggle" :aria-expanded="expandedThreads.has(thread.id)" @click="toggleThread(thread.id)">{{ expandedThreads.has(thread.id) ? '收起讨论' : '查看讨论（' + thread.replies.length + ' 条回复）' }}</button>
        </div>
        <p v-if="!detail.comments.length" class="field-hint mt-4">还没有留言，来接上第一句话。</p>
      </section>
      <p v-if="!detail.post.canInteract" class="field-hint mt-6">
        圈子已归档，暂时不能评论或补充。
      </p>
      <form :aria-busy="busy || uploading || loading" v-else class="post-detail-composer mt-5 space-y-2.5" @submit.prevent="submit">
        <div v-if="replyTo && mode === 'comment'" class="reply-context"><div class="reply-context-copy"><strong class="reply-context-name">回复 {{ replyTo.author.displayName }}</strong><p class="reply-context-excerpt">{{ replyTo.body }}</p></div><button type="button" class="icon-button" aria-label="取消回复" @click="replyTo = undefined"><X :size="14" /></button></div>
        <div class="type-picker" v-if="detail.post.kind === 'MEMORY'">
          <button
            type="button"
            :class="{ selected: mode === 'contribution' }"
            :aria-pressed="mode === 'contribution'"
            :disabled="busy || uploading"
            @click="mode = 'contribution'"
          >
            <Users :size="14" />补充我的视角</button
          ><button
            type="button"
            :class="{ selected: mode === 'comment' }"
            :aria-pressed="mode === 'comment'"
            :disabled="busy || uploading"
            @click="mode = 'comment'"
          >
            <MessageCircle :size="14" />只是聊聊
          </button>
        </div>
        <div id="story-writing-mode" class="story-writing-mode" role="status" aria-live="polite">
          <strong>正在写：{{ mode === 'contribution' ? '回忆补充' : '评论' }}</strong>
          <span>{{ mode === 'contribution' ? '这段话会成为共同回忆的一部分。' : '这段话会留在评论区。' }}</span>
        </div>
        <label class="field"
          ><span class="sr-only">{{ mode === 'contribution' ? '你的补充' : '你的评论' }}</span
          ><textarea
            v-model="text"
            ref="replyInput"
            aria-describedby="story-writing-mode"
            class="input !min-h-[68px]"
            :maxlength="mode === 'contribution' ? 5000 : 2000"
            required
            :placeholder="
              mode === 'contribution'
                ? '我还记得…（你的补充会成为这段回忆的一部分）'
                : '和朋友说点什么…'
            "
            @keydown.ctrl.enter.prevent="submit"
            @keydown.meta.enter.prevent="submit"
          />
        </label>
        <MentionPicker v-model="mentionUserIds" :circle-id="detail.post.circleId" :disabled="busy || uploading" />
        <PhotoOrganizer v-if="mode === 'contribution'" v-model="images" :context-key="space.postId + ':' + detail?.post.revision + ':' + detail?.post.contributionCount" :disabled="busy || uploading" alt="准备补充的照片" remove-label="移除补充照片" />
        <div class="flex justify-between items-center gap-3">
          <div>
            <input
              ref="input"
              class="hidden"
              type="file"
              :accept="IMAGE_ACCEPT"
              multiple
              @change="upload"
            /><button
              v-if="mode === 'contribution'"
              class="text-link"
              type="button"
              :disabled="uploading"
              @click="input?.click()"
            >
              <LoaderCircle v-if="uploading" class="spinner" :size="14" /><ImagePlus
                v-else
                :size="14"
              />补张照片</button
            ><span v-else class="field-hint flex gap-1.5 items-center"
              ><Heart :size="12" />好好说话，慢慢分享</span
            >
          </div>
          <button
            class="button button-primary"
            type="submit"
            title="支持 Ctrl / ⌘ + Enter 快捷提交"
            :disabled="busy || uploading || !text.trim()"
          >
            <LoaderCircle v-if="busy" :size="14" class="spinner" /><Send v-else :size="13" />{{
              mode === 'contribution' ? '补上这一笔' : '发送留言'
            }}
          </button>
        </div>
      </form></div></div>
    <footer v-if="detail && !historyOpen" class="post-detail-actions" aria-label="详情互动入口">
      <template v-if="detail.post.canInteract">
        <button type="button" class="button" :disabled="busy || uploading || !!editing" @click="focusComposer('comment')"><MessageCircle :size="16" />写评论</button>
        <button v-if="detail.post.kind === 'MEMORY'" type="button" class="button button-primary" :disabled="busy || uploading || !!editing" @click="focusComposer('contribution')"><Users :size="16" />补充回忆</button>
      </template>
      <p v-else class="field-hint post-detail-readonly">圈子已归档，暂时不能评论或补充。</p>
    </footer>
  </BaseModal>
</template>
