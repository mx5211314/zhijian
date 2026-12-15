<script setup lang="ts">
import { useOperationFeedback } from '../composables/use-operation-feedback'
const reportFailure = useOperationFeedback()
import { computed, ref } from 'vue'
import {
  ArrowUpRight,
  BookOpen,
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
import { useTextOverflow } from '../composables/use-text-overflow'
import { useDetailsMenu } from '../composables/use-details-menu'
const props = defineProps<{ post: Post; keyword?: string; priority?: boolean }>()
const confirmation = useConfirmationStore()
const undo = useUndoStore()
const moreMenu = useDetailsMenu()
const emit = defineEmits<{ update: [post: Post]; deleted: [id: number] }>()
const space = useSpaceStore(),
  auth = useAuthStore(),
  busy = ref(false),
  url = computed(() => safeExternalUrl(props.post.linkUrl))
const photoRefs = computed(() => props.post.images.map(({ id }) => ({ id, postId: props.post.id })))
const singlePhotoStyle = computed(() => {
  if (props.post.images.length !== 1) return undefined
  const first = props.post.images[0]
  if (!first?.width || !first?.height) return undefined
  const ratio = first.width / first.height
  return { '--single-photo-ratio': String(Number(ratio.toFixed(3))) }
})
const excerpt = computed(() => searchExcerpt(props.post.body, props.keyword))
const bodyElement = ref<HTMLElement>()
const bodyOverflow = useTextOverflow(bodyElement, () => [excerpt.value, props.keyword])
const showFullStory = computed(() => bodyOverflow.value || excerpt.value !== props.post.body)
const needsDetailEntry = computed(() => showFullStory.value || !props.post.title.trim() || props.post.images.length > 6)
function openPost() {
  space.postId = props.post.id
}
async function toggle(type: 'react' | 'bookmark') {
  const report = reportFailure.capture()
  if (busy.value || (type === 'react' && !props.post.canInteract)) return false
  busy.value = true
  const postId = props.post.id,
    ownerId = auth.user?.id,
    folderId = props.post.bookmarkFolderId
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
      if (!next.bookmarked && ownerId)
        undo.offer({
          key: 'bookmark:' + postId,
          ownerId,
          text: '已取消收藏',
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
      message:
        props.post.author.id === auth.user?.id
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
    if (ownerId)
      undo.offer({
        key: 'deletion:' + receipt.deletionId,
        ownerId,
        text: '记录已移入回收站',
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
          ><span v-if="post.kind === 'MEMORY'" class="memory-tag"
            ><Users :size="12" aria-hidden="true" />共同回忆</span
          >
          <span v-if="post.pinPosition != null" class="pin-badge">置顶</span>
        </div>
        <div class="post-meta">
          <RouterLink
            v-if="post.circleId"
            :to="'/circles/' + post.circleId"
            class="post-circle-context"
            :aria-label="post.circleName + '，圈内成员可见'"
            :title="post.circleName + ' · 圈内成员可见'"
            >{{ post.circleName }}</RouterLink
          >
          <span v-if="post.visibility === 'SELF'" class="post-private-context"
            ><LockKeyhole :size="11" aria-hidden="true" />仅自己可见</span
          >
          <time
            :datetime="post.createdAt"
            :title="'发布时间：' + new Date(post.createdAt).toLocaleString('zh-CN')"
            >{{ relativeDate(post.createdAt) }}</time
          >
        </div>
      </div>
      <div class="post-card-controls">
        <details
          :ref="moreMenu.bind"
          class="post-more-menu"
          @keydown="moreMenu.onKeydown"
          @click="moreMenu.onClick"
        >
          <summary aria-label="记录更多操作">
            <MoreHorizontal :size="20" aria-hidden="true" /><span class="sr-only">更多</span>
          </summary>
          <div class="post-more-panel">
            <p class="post-more-context">
              {{ post.visibility === 'SELF' ? '仅自己可见' : '圈内成员可见'
              }}<span v-if="post.updatedAt && post.updatedAt !== post.createdAt"> · 已编辑</span>
            </p>
            <PinButton :post="post" show-label @update="emit('update', $event)" />
            <button v-if="post.kind === 'NOTE' && post.author.id === auth.user?.id"
              type="button" class="post-more-action" @click="space.openPublication(post.id)">
              <Share2 :size="15" aria-hidden="true" />创建公开链接
            </button>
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
      <button v-if="post.title.trim()" type="button" class="post-title" @click="openPost">
        <HighlightedText :text="post.title" :keyword="keyword" />
      </button>
      <p ref="bodyElement" class="post-text clamped">
        <HighlightedText :text="excerpt" :keyword="keyword" />
      </p>
      <MentionTags :mentions="post.mentions" />
      <button v-if="needsDetailEntry" type="button" class="text-link post-detail-entry" @click="openPost">
        {{ showFullStory ? '阅读全文' : '查看详情' }}<BookOpen :size="14" aria-hidden="true" />
      </button>
    </div>
    <div
      v-if="post.images.length"
      class="post-images"
      :class="{
        single: post.images.length === 1,
        multiple: post.images.length === 2,
        quad: post.images.length === 4,
        many: post.images.length === 3 || post.images.length > 4,
      }"
      :style="singlePhotoStyle"
    >
      <button
        v-for="(image, index) in post.images.slice(0, 6)"
        :key="image.id"
        :aria-label="'查看' + (post.title || '这条日常') + '的第' + (index + 1) + '张照片'"
        @click="space.openPhotos(photoRefs, image.id)"
      >
        <ResponsiveImage
          fallback="photo" retry-on-parent
          :src="image.url"
          :alt="image.caption?.trim() || (post.title || '朋友分享') + ' · 照片 ' + (index + 1)"
          :priority="priority && index === 0"
          :sizes="
            post.images.length === 1
              ? '(max-width: 639px) 90vw, 640px'
              : '(max-width: 639px) 44vw, 320px'
          "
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
      class="flex items-center gap-2 text-[11px] bg-[var(--theme-surface-soft)] p-3 rounded-lg mt-2 text-[var(--theme-ink)] overflow-hidden"
      ><Link2 :size="13" class="shrink-0" /><span class="truncate">{{ url }}</span
      ><ArrowUpRight :size="12" class="ml-auto shrink-0"
    /></a>
    <div v-if="post.location || post.occurredOn || post.timeLabel" class="post-location">
      <span v-if="post.location" class="flex items-center gap-1"
        ><MapPin :size="11" />{{ post.location }}</span
      ><span
        v-if="post.occurredOn || post.timeLabel"
        class="flex items-center gap-1"
        :class="{ 'ml-3': post.location }"
        ><CalendarDays :size="11" aria-hidden="true" /><span
          >发生于
          <time v-if="post.occurredOn" :datetime="post.occurredOn">{{
            fullDate(post.occurredOn)
          }}</time
          ><template v-if="post.timeLabel"
            >{{ post.occurredOn ? ' · ' : '' }}{{ post.timeLabel }}</template
          ></span
        ></span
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
        <Heart :size="17" :fill="post.reacted ? 'currentColor' : 'none'" aria-hidden="true" />喜欢<span v-if="post.reactionCount">{{
          post.reactionCount
        }}</span></button
      ><button
        class="post-action"
        :aria-label="'评论，查看评论，' + post.commentCount + ' 条'"
        @click="space.postId = post.id"
      >
        <MessageCircle :size="16" aria-hidden="true" />评论<span v-if="post.commentCount">{{
          post.commentCount
        }}</span></button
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

<style scoped>
#app .post-card { margin-bottom: 20px; padding: 22px 24px 0; border-color: var(--theme-line); box-shadow: none; }
#app .post-card .post-name { font-size: 14px; font-weight: 600; color: var(--visual-ink); }
#app .post-card .post-meta { margin-top: 2px; font-size: 13px; line-height: 1.5; gap: 3px 10px; }
#app .post-card .memory-tag { font-size: 12px; color: var(--theme-ink); }
#app .post-card .post-body { padding: 10px 0 12px; }
#app .post-card .post-title { display: block; width: fit-content; max-width: 100%; min-height: 44px; margin-bottom: 4px; padding-block: 5px; font-family: var(--font-sans); font-size: 18px; line-height: 1.6; font-weight: 600; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
#app .post-card .post-title:hover { color: var(--visual-evergreen); }
#app .post-card .post-title:focus-visible { outline: 2px solid var(--visual-evergreen); outline-offset: 3px; border-radius: 4px; }
#app .post-card .post-text { font-family: var(--font-sans); font-size: 15px; line-height: 1.85; color: var(--theme-ink); }
#app .post-card .post-detail-entry { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; margin-top: 2px; font-size: 13px; }
#app .post-card .post-images { margin: 0 0 12px; gap: 8px; }
#app .post-card .post-images.multiple { grid-template-columns: repeat(2, minmax(0, 1fr)); }
#app .post-card .post-images > button { position: relative; overflow: hidden; border: 0; border-radius: 8px; background: var(--theme-surface-soft); }
#app .post-card .post-images :deep(.responsive-image) { position: absolute; inset: 0; width: 100%; height: 100%; }
#app .post-card .post-images :deep(img) { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; max-height: none; border: 0; transform: none; object-fit: inherit; }
#app .post-card .post-images.single > button { width: 100%; aspect-ratio: var(--single-photo-ratio, 1.5); max-height: 400px; }
#app .post-card .post-images.single :deep(.responsive-image) { object-fit: contain; }
#app .post-card .post-images:not(.single) > button { aspect-ratio: 4 / 3; }
#app .post-card .post-location { margin-block: 6px 10px; gap: 6px 14px; font-size: 13px; line-height: 1.7; }
#app .post-card .post-location > span { margin-left: 0; }
#app .post-card .post-actions { display: flex; align-items: center; gap: 4px 10px; min-height: 58px; margin-top: 0; padding-block: 6px; }
#app .post-card .post-action { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 8px; gap: 6px; border-radius: 6px; font-size: 13px; }
#app .post-card .bookmark-action { margin-left: auto; }
#app .post-card .post-contribute { flex-basis: 100%; justify-content: flex-start; margin: 0; padding: 8px 0; border-top: 1px solid var(--visual-line); }
#app .homepage-large .post-card .post-text { font-size: 16px; }
#app .homepage-large .post-card .post-images.single > button { max-height: 560px; aspect-ratio: min(var(--single-photo-ratio, 1.5), 1); }
@media (max-width: 640px) {
  #app .post-card { padding: 16px 14px 0; margin-bottom: 16px; }
  #app .post-card .post-title { font-size: 17px; }
  #app .post-card .post-body { padding: 8px 0 10px; }
  #app .post-card .post-images.single > button { max-height: 300px; }
  #app .homepage-large .post-card .post-images.single > button { max-height: 440px; }
  #app .post-card .post-actions { gap: 4px; }
  #app .post-card .post-action { padding-inline: 6px; }
}
:root[data-accessibility-large-text] #app .post-card :is(.post-text, .post-title) { font-size: max(1.125rem, 18px); }
:root[data-accessibility-large-text] #app .post-card :is(.post-meta, .post-action, .post-location, .post-detail-entry) { font-size: max(1rem, 16px); }
:root[data-accessibility-high-contrast] #app .post-card :is(.post-meta, .post-text, .post-location) { color: var(--theme-ink); }
.post-card .post-title:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}
.post-card .post-detail-entry {
  min-height: 44px;
}
.post-card .post-author {
  grid-template-columns: 36px minmax(0, 1fr) 44px;
  align-items: start;
}
.post-card .post-identity {
  display: block;
  width: auto;
}
.post-card .post-name {
  font-size: 14px;
}
.post-card .post-meta {
  margin-top: 3px;
  gap: 3px 10px;
  font-size: 11px;
}
.post-circle-context {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.post-private-context {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.post-card .post-card-controls {
  grid-column: auto;
  margin: 0;
}
.post-more-context {
  padding: 7px 10px;
  color: #626962;
  font-size: 12px;
}
.post-card .post-body {
  padding-top: 10px;
}
.post-card .post-actions {
  gap: 4px 14px;
}
.post-card .post-action {
  min-width: 44px;
  min-height: 44px;
}
.post-card .post-location > span {
  align-items: flex-start;
}
.post-card .post-location svg {
  flex-shrink: 0;
  margin-top: 3px;
}
.post-card .memory-tag {
  background: transparent;
  padding: 0;
  white-space: nowrap;
  flex-shrink: 0;
}
@media (max-width: 680px), (pointer: coarse) {
  .post-card .post-author {
    grid-template-columns: 36px minmax(0, 1fr);
  }
  .post-card .post-card-controls {
    grid-column: 1 / -1;
    margin-top: 2px;
  }
}
@media (max-width: 400px) {
  .post-card .post-actions {
    gap: 3px 10px;
  }
  .post-card .post-contribute {
    margin-left: 0;
  }
}
</style>
