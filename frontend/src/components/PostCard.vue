<script setup lang="ts">
import { useOperationFeedback } from '../composables/use-operation-feedback'
const reportFailure = useOperationFeedback()
import { computed, ref } from 'vue'
import {
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  Flag,
  Heart,
  Link2,
  LockKeyhole,
  MapPin,
  MoreHorizontal,
  MessageCircle,
  Pencil,
  Plus,
  Share2,
  Trash2,
  Users,
  UserRoundX,
} from '@lucide/vue'
import type { Post } from '../types'
import { api } from '../lib/api'
import { fullDate, relativeDate, safeExternalUrl } from '../lib/format'
import { searchExcerpt } from '../lib/content-organization'
import { useSpaceStore } from '../stores/space'
import { useAuthStore } from '../stores/auth'
import { useConfirmationStore } from '../stores/confirmation'
import { useUndoStore } from '../stores/undo'
import { recordProtection } from '../lib/record-protection'
import Avatar from './Avatar.vue'
import ResponsiveImage from './ResponsiveImage.vue'
import HighlightedText from './HighlightedText.vue'
import MentionTags from './MentionTags.vue'
import PinButton from './PinButton.vue'
const props = defineProps<{ post: Post; keyword?: string; priority?: boolean }>()
const confirmation = useConfirmationStore()
const undo = useUndoStore()
const emit = defineEmits<{ update: [post: Post]; deleted: [id: number] }>()
const space = useSpaceStore(),
  auth = useAuthStore(),
  busy = ref(false),
  url = computed(() => safeExternalUrl(props.post.linkUrl))
const photoRefs = computed(() => props.post.images.map(({ id }) => ({ id, postId: props.post.id })))
function openPost() {
  space.postId = props.post.id
}
async function toggle(type: 'react' | 'bookmark') {
  const report = reportFailure.capture()
  if (busy.value || (type === 'react' && !props.post.canInteract)) return false
  busy.value = true
  const postId = props.post.id, ownerId = auth.user?.id, folderId = props.post.bookmarkFolderId
  try {
    const next = await api[type](
      postId,
      type === 'react' ? !props.post.reacted : !props.post.bookmarked,
    )
    if (auth.user?.id !== ownerId || auth.contentHidden) return
    emit('update', next)
    reportFailure.clear(type === 'react' ? '重试点赞' : '重试收藏')
    if (type === 'bookmark') {
      undo.invalidate('bookmark:' + postId)
      if (!next.bookmarked && ownerId) undo.offer({
        key: 'bookmark:' + postId, ownerId, text: '已取消收藏',
        undo: async () => {
          const restored = await api.restoreBookmark(postId, folderId)
          if (auth.user?.id !== ownerId || auth.contentHidden) return
          emit('update', restored)
          await space.changed()
        },
      })
      else space.message('已放进收藏，慢慢回看。')
    }
  } catch (e) {
    report(e, () => toggle(type), type === 'react' ? '重试点赞' : '重试收藏')
  } finally {
    busy.value = false
  }
}
async function remove() {
  const report = reportFailure.capture()
  if (busy.value) return false
  const postId = props.post.id
  const ownerId = auth.user?.id
  if (
    !(await confirmation.ask({
      title: '删除这条记录？',
      message: props.post.author.id === auth.user?.id
        ? '记录、照片、共同补充和评论将一起移入回收站，30 天内可在“我的空间 → 删除回收站”恢复。'
        : '这条记录将作为圈主管理删除，保留 30 天后清理。原作者不能自行恢复。',
      confirmLabel: '删除记录',
      tone: 'danger',
    }))
  )
    return false
  if (busy.value || props.post.id !== postId || auth.user?.id !== ownerId) return false
  busy.value = true
  try {
    const receipt = await api.deletePost(postId)
    if (auth.user?.id !== ownerId || auth.contentHidden) return
    emit('deleted', postId)
    reportFailure.clear('重试删除记录')
    if (ownerId) undo.offer({
      key: 'deletion:' + receipt.deletionId, ownerId, text: '记录已移入回收站',
      expiresAt: Date.parse(receipt.undoUntil),
      undo: async () => {
        await recordProtection.undoDeletion(receipt.deletionId)
        if (auth.user?.id === ownerId && !auth.contentHidden) await space.changed()
      },
    })
    await space.changed()
    space.message('记录已移入回收站，保留 30 天')
  } catch (e) {
    report(e, remove, '重试删除记录')
  } finally {
    busy.value = false
  }
}
async function blockAuthor() {
  const report = reportFailure.capture()
  if (busy.value || props.post.author.id === auth.user?.id) return false
  const authorId = props.post.author.id
  if (
    !(await confirmation.ask({
      title: '屏蔽「' + props.post.author.displayName + '」？',
      message: '你们的内容将互不可见，但不会退出共同圈子。之后可以在社区安全中解除。',
      confirmLabel: '屏蔽账号',
      tone: 'danger',
    }))
  )
    return false
  if (busy.value || props.post.author.id !== authorId) return false
  busy.value = true
  try {
    await api.block(authorId)
    await space.changed()
    space.message('已屏蔽该账号；可在“社区安全”中解除。')
    reportFailure.clear('重试屏蔽账号')
  } catch (e) {
    report(e, blockAuthor, '重试屏蔽账号')
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <article class="paper-panel post-card" :data-post-id="post.id">
    <div class="post-author">
      <Avatar :user="post.author" :size="36" />
      <div class="post-identity">
        <div class="post-identity-line">
          <span class="post-name">{{ post.author.displayName }}</span
          ><RouterLink v-if="post.circleId" :to="'/circles/' + post.circleId" class="post-tag">{{
            post.circleName
          }}</RouterLink>
        </div>
        <div class="post-meta">
          <span>{{ relativeDate(post.createdAt) }}</span
          ><span>·</span><LockKeyhole :size="9" /><span>{{
            post.visibility === 'SELF' ? '仅自己可见' : '圈内可见'
          }}</span
          ><template v-if="post.updatedAt && post.updatedAt !== post.createdAt"
            ><span>·</span><span>已编辑</span></template
          >
        </div>
      </div>
      <div class="post-card-controls">
        <span v-if="post.pinPosition != null" class="pin-badge">置顶</span>
        <PinButton :post="post" @update="emit('update', $event)" />
        <span v-if="post.kind === 'MEMORY'" class="memory-tag"><Users :size="12" />共同记录</span>
        <details class="post-more-menu">
          <summary aria-label="记录更多操作"><MoreHorizontal :size="17" aria-hidden="true" /><span>更多</span></summary>
          <div class="post-more-panel">
            <button
              v-if="post.author.id !== auth.user?.id"
              type="button"
              class="post-more-action"
              :aria-label="'举报来自' + post.author.displayName + '的记录'"
              @click="space.openSafetyReport('POST', post.id)"
            >
              <Flag :size="14" />举报记录
            </button>
            <button
              v-if="post.author.id !== auth.user?.id"
              type="button"
              class="post-more-action"
              :aria-label="'屏蔽' + post.author.displayName"
              @click="blockAuthor"
            >
              <UserRoundX :size="14" />屏蔽作者
            </button>
            <button
              v-if="post.canEdit"
              type="button"
              class="post-more-action"
              aria-label="编辑记录"
              @click="space.editPost(post)"
            >
              <Pencil :size="14" />编辑记录
            </button>
            <button
              v-if="post.canDelete"
              type="button"
              class="post-more-action post-more-danger"
              aria-label="删除记录"
              @click="remove"
            >
              <Trash2 :size="14" />删除记录
            </button>
          </div>
        </details>
      </div>
    </div>
    <div class="post-body">
      <button v-if="post.title" class="post-title" @click="openPost">
        <HighlightedText :text="post.title" :keyword="keyword" />
      </button>
      <p class="post-text clamped"><HighlightedText :text="searchExcerpt(post.body, keyword)" :keyword="keyword" /></p>
      <MentionTags :mentions="post.mentions" />
      <button v-if="post.body.length > 130" class="text-link mt-2" @click="openPost">
        展开这段故事<ArrowUpRight :size="12" />
      </button>
    </div>
    <div
      v-if="post.images.length"
      class="post-images"
      :class="{ multiple: post.images.length === 2, many: post.images.length > 2 }"
    >
      <button
        v-for="(image, index) in post.images.slice(0, 6)"
        :key="image.id"
        :aria-label="'查看' + (post.title || '这条日常') + '的第' + (index + 1) + '张照片'"
        @click="space.openPhotos(photoRefs, image.id)"
      >
        <ResponsiveImage
          :src="image.url"
          :alt="image.caption?.trim() || (post.title || '朋友分享') + ' · 照片 ' + (index + 1)"
          :priority="priority && index === 0"
          :sizes="post.images.length === 1 ? '(max-width: 639px) 90vw, 640px' : '(max-width: 639px) 44vw, 320px'"
          :width="image.width"
          :height="image.height"
        />
      </button>
    </div>
    <a
      v-if="url"
      :href="url"
      target="_blank"
      rel="noopener noreferrer"
      class="flex items-center gap-2 text-[11px] bg-[#f1f4ea] p-3 rounded-lg mt-2 text-[#5e724c] overflow-hidden"
      ><Link2 :size="13" class="shrink-0" /><span class="truncate">{{ url }}</span
      ><ArrowUpRight :size="12" class="ml-auto shrink-0"
    /></a>
    <div class="post-location">
      <span v-if="post.location" class="flex items-center gap-1"
        ><MapPin :size="11" />{{ post.location }}</span
      ><span
        v-if="post.occurredOn || post.timeLabel"
        class="flex items-center gap-1"
        :class="{ 'ml-3': post.location }"
        ><CalendarDays :size="11" />{{ post.timeLabel || fullDate(post.occurredOn) }}</span
      >
    </div>
    <footer class="post-actions">
      <button
        class="post-action heart"
        :class="{ on: post.reacted }"
        :aria-pressed="post.reacted"
        :aria-label="
          (post.reacted ? '取消喜欢' : '喜欢这条记录') + '，' + post.reactionCount + ' 人喜欢'
        "
        :disabled="busy || !post.canInteract"
        @click="toggle('react')"
      >
        <Heart :size="16" />{{ post.reactionCount || '喜欢' }}</button
      ><button
        class="post-action"
        :aria-label="'聊聊，查看评论，' + post.commentCount + ' 条'"
        @click="space.postId = post.id"
      >
        <MessageCircle :size="16" />{{ post.commentCount || '聊聊' }}</button
      ><button
        class="post-action bookmark-action"
        :class="{ on: post.bookmarked }"
        :aria-pressed="post.bookmarked"
        :aria-label="post.bookmarked ? '已收藏，点击取消收藏' : '收藏记录'"
        :disabled="busy"
        @click="toggle('bookmark')"
      >
        <Bookmark :size="16" :fill="post.bookmarked ? 'currentColor' : 'none'" aria-hidden="true" />
        <span>{{ post.bookmarked ? '已收藏' : '收藏' }}</span></button
      ><button
        v-if="post.kind === 'NOTE' && post.author.id === auth.user?.id"
        class="post-action ml-auto"
        @click="space.openPublication(post.id)"
      >
        <Share2 :size="15" />分享链接</button
      ><button
        v-if="post.kind === 'MEMORY'"
        class="post-action post-contribute"
        :disabled="!post.canInteract"
        @click="space.postId = post.id"
      >
        <Plus :size="13" /><span>{{ post.canInteract ? '补上我的视角' : '圈子已归档' }}</span
        ><span v-if="post.contributionCount" class="optional text-[11px]"
          >· {{ post.contributionCount }} 段补充</span
        >
      </button>
    </footer>
  </article>
</template>
