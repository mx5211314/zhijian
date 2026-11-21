<script setup lang="ts">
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
  MessageCircle,
  Pencil,
  Plus,
  Share2,
  Trash2,
  Users,
  UserRoundX,
} from '@lucide/vue'
import type { Post } from '../types'
import { api, errorMessage } from '../lib/api'
import { fullDate, relativeDate, safeExternalUrl } from '../lib/format'
import { useSpaceStore } from '../stores/space'
import { useAuthStore } from '../stores/auth'
import Avatar from './Avatar.vue'
const props = defineProps<{ post: Post }>()
const emit = defineEmits<{ update: [post: Post]; deleted: [id: number] }>()
const space = useSpaceStore(),
  auth = useAuthStore(),
  busy = ref(false),
  url = computed(() => safeExternalUrl(props.post.linkUrl))
const photoRefs = computed(() => props.post.images.map(({ id }) => ({ id, postId: props.post.id })))
async function toggle(type: 'react' | 'bookmark') {
  if (busy.value || (type === 'react' && !props.post.canInteract)) return
  busy.value = true
  try {
    const next = await api[type](
      props.post.id,
      type === 'react' ? !props.post.reacted : !props.post.bookmarked,
    )
    emit('update', next)
    if (type === 'bookmark')
      space.message(next.bookmarked ? '已放进收藏，慢慢回看。' : '已取消收藏')
  } catch (e) {
    space.message(errorMessage(e), true)
  } finally {
    busy.value = false
  }
}
async function remove() {
  if (!window.confirm('确定删除这条记录吗？其中的共同补充和评论也会被移除。')) return
  try {
    await api.deletePost(props.post.id)
    emit('deleted', props.post.id)
    await space.changed()
    space.message('记录已删除')
  } catch (e) {
    space.message(errorMessage(e), true)
  }
}
async function blockAuthor() {
  if (props.post.author.id === auth.user?.id) return
  if (
    !confirm(
      '屏蔽「' +
        props.post.author.displayName +
        '」后，你们的内容将互不可见，但仍保持圈子成员关系。',
    )
  )
    return
  try {
    await api.block(props.post.author.id)
    await space.changed()
    space.message('已屏蔽该账号；可在“社区安全”中解除。')
  } catch (e) {
    space.message(errorMessage(e), true)
  }
}
</script>
<template>
  <article class="paper-panel post-card" :data-post-id="post.id">
    <div class="post-author">
      <Avatar :user="post.author" :size="36" />
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-2">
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
      <span v-if="post.kind === 'MEMORY'" class="memory-tag"><Users :size="10" />共同记录</span
      ><button
        v-if="post.author.id !== auth.user?.id"
        class="icon-button !size-6"
        :aria-label="'举报来自' + post.author.displayName + '的记录'"
        @click="space.openSafetyReport('POST', post.id)"
      >
        <Flag :size="12" /></button
      ><button
        v-if="post.author.id !== auth.user?.id"
        class="icon-button !size-6"
        :aria-label="'屏蔽' + post.author.displayName"
        @click="blockAuthor"
      >
        <UserRoundX :size="12" /></button
      ><button
        v-if="post.canEdit"
        class="icon-button !size-6"
        aria-label="编辑记录"
        @click="space.editPost(post)"
      >
        <Pencil :size="13" /></button
      ><button
        v-if="post.canDelete"
        class="icon-button !size-6 ml-1"
        aria-label="删除记录"
        @click="remove"
      >
        <Trash2 :size="13" />
      </button>
    </div>
    <div class="post-body">
      <button v-if="post.title" class="post-title" @click="space.postId = post.id">
        {{ post.title }}
      </button>
      <p class="post-text clamped">{{ post.body }}</p>
      <button v-if="post.body.length > 130" class="text-link mt-2" @click="space.postId = post.id">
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
        <img
          :src="image.url"
          :alt="(post.title || '朋友分享') + ' · 照片 ' + (index + 1)"
          loading="lazy"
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
        class="post-action"
        :class="{ on: post.bookmarked }"
        :aria-pressed="post.bookmarked"
        :aria-label="post.bookmarked ? '取消收藏' : '收藏记录'"
        :disabled="busy"
        @click="toggle('bookmark')"
      >
        <Bookmark :size="15" /></button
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
