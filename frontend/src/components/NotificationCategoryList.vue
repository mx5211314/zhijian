<script setup lang="ts">
import { onBeforeUnmount, ref, toRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  CalendarDays,
  CheckCheck,
  LoaderCircle,
  MessageCircle,
  RefreshCw,
  Users,
} from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { notificationLocation } from '../lib/notification-navigation'
import { relativeDate } from '../lib/format'
import { interactionLabel } from '../lib/circle-interactions'
import {
  categoryLabels,
  type CategoryItem,
  type NotificationCategory,
} from '../lib/notification-categories'
import { useNotificationCategory } from '../composables/use-notification-category'
import { useNotificationUnreadStore } from '../stores/notification-unread'
import { useSpaceStore } from '../stores/space'
import Avatar from './Avatar.vue'
import EmptyState from './EmptyState.vue'
import ListContinuation from './ListContinuation.vue'

const props = defineProps<{ category: NotificationCategory; preview?: boolean }>()
const emit = defineEmits<{ read: [] }>()
const router = useRouter(), route = useRoute(),
  space = useSpaceStore()
const unreadStore = useNotificationUnreadStore()
const { items, cursor, unread, loading, loaded, reading, error, retryMore, load, read } =
  useNotificationCategory(toRef(props, 'category'))
const opening = ref(false)
let active = true
onBeforeUnmount(() => {
  active = false
})
async function open(item: CategoryItem) {
  if (opening.value || reading.value) return
  const category = props.category
  opening.value = true
  error.value = ''
  try {
    if ('postId' in item) {
      await router.push(notificationLocation(route, item.id))
      return
    }
    if (item.activityId) await api.activity(item.circleId, item.activityId)
    if (!active || props.category !== category) return
    if (!(await read([item.id])) || !active || props.category !== category) return
    emit('read')
    await router.push({
        path: `/circles/${item.circleId}`,
        query: { tab: 'activities', activity: String(item.activityId) },
      })
  } catch (cause) {
    if (active && props.category === category) error.value = errorMessage(cause)
  } finally {
    if (active) opening.value = false
  }
}
async function readLoaded() {
  if (loading.value || reading.value || opening.value) return
  const ids = items.value.filter((item) => !item.read).map((item) => item.id)
  try {
    await read(ids)
  } finally {
    if (active) {
      if (props.category !== 'activities')
        space.markResponsesRead(
          items.value.filter((item) => item.read && ids.includes(item.id)).map((item) => item.id),
        )
      emit('read')
    }
  }
}
async function readAll() {
  if (loading.value || reading.value || opening.value) return
  try {
    await unreadStore.readCategory(props.category)
    emit('read')
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
</script>

<template>
  <section :aria-label="categoryLabels[category] + '通知'" :aria-busy="loading">
    <div v-if="!preview" class="section-heading flex-wrap gap-3">
      <span class="field-hint">{{
        unread ? `${unread} 条未读通知` : categoryLabels[category]
      }}</span>
      <button
        type="button"
        class="text-link"
        :disabled="loading || reading || opening"
        @click="load(false)"
      >
        <RefreshCw :size="14" />刷新通知
      </button>
      <button
        v-if="category === 'activities' && items.some((item) => !item.read)"
        type="button"
        class="text-link"
        :disabled="loading || reading || opening"
        @click="readLoaded"
      >
        <CheckCheck :size="14" />{{ reading ? '正在标记…' : '本页标为已读' }}
      </button>
      <button
        v-else-if="category !== 'activities' && unreadStore.counts[category]"
        type="button"
        class="text-link"
        :disabled="loading || reading || opening || !!unreadStore.marking"
        @click="readAll"
      >
        <CheckCheck :size="14" />{{ unreadStore.marking === category ? '正在标记…' : '标记当前分类已读' }}
      </button>
    </div>
    <p v-if="error" role="alert" class="error-text mb-4">
      {{ error }}
      <button
        type="button"
        class="text-link"
        :disabled="loading || reading"
        @click="load(retryMore)"
      >
        重新加载通知
      </button>
    </p>
    <p :aria-busy="loading" v-if="loading && !items.length" role="status" class="loading">
      <LoaderCircle :size="18" class="spinner" />正在取回通知…
    </p>
    <div v-if="items.length" class="paper-panel overflow-hidden">
      <button
        v-for="item in (preview ? items.slice(0, 3) : items)"
        :key="item.id"
        type="button"
        class="notification-item"
        :class="{ unread: !item.read }"
        :disabled="opening || reading"
        @click="open(item)"
      >
        <Avatar v-if="'actor' in item" :user="item.actor" :size="38" />
        <CalendarDays v-else :size="24" class="shrink-0 text-[var(--theme-ink)]" aria-hidden="true" />
        <div class="flex-1 min-w-0 text-left">
          <div class="notification-item-title text-[var(--theme-ink)]">
            <template v-if="'actor' in item"
              ><span class="font-medium">{{ item.actor.displayName }}</span>
              {{ interactionLabel(item) }}</template
            ><template v-else>活动报名有更新</template>
          </div>
          <p class="notification-item-body mt-2 line-clamp-2">{{ item.body }}</p>
          <div class="notification-item-meta mt-3 flex items-center gap-2">
            <Users v-if="item.kind === 'CONTRIBUTION'" :size="14" aria-hidden="true" /><MessageCircle
              v-else
              :size="14"
              aria-hidden="true"
            /><span class="truncate">{{ 'postTitle' in item ? item.postTitle : item.title }}</span
            ><span class="ml-auto shrink-0">{{ relativeDate(item.createdAt) }}</span>
          </div>
        </div>
        <span
          v-if="!item.read"
          class="notification-unread-dot mt-2 shrink-0"
          aria-label="未读"
        />
      </button>
    </div>
    <ListContinuation
      v-if="!preview"
      :enabled="!!cursor && !error && !reading && !opening"
      :loading="loading && !!items.length"
      label="加载更多通知"
      @more="load(true)"
    />
    <EmptyState
      v-if="loaded && !loading && !error && !items.length"
      :title="'暂时没有' + categoryLabels[category] + '通知'"
      text="这个分类的新消息会出现在这里。"
    />
  </section>
</template>
