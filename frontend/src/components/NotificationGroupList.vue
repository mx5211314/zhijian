<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { LoaderCircle, RefreshCw } from '@lucide/vue'
import { createNotificationGroupState } from '../stores/notification-groups'
import { useSpaceStore } from '../stores/space'
import { useAuthStore } from '../stores/auth'
import { useNotificationUnreadStore } from '../stores/notification-unread'
import { notificationLocation } from '../lib/notification-navigation'
import { errorMessage } from '../lib/api'
import type { Notification } from '../types'
import type { InteractionCategory } from '../lib/notification-categories'
import NotificationGroupItem from './NotificationGroupItem.vue'
import ListContinuation from './ListContinuation.vue'
import EmptyState from './EmptyState.vue'

const props = defineProps<{ category?: InteractionCategory; preview?: boolean }>()
const emit = defineEmits<{ read: []; navigate: [] }>()
const state = createNotificationGroupState(() => props.category)
const { items, unread, loading, loaded, error, reading, hasMore, retryMore } = state
const route = useRoute(), router = useRouter(), space = useSpaceStore(), auth = useAuthStore()
const unreadState = useNotificationUnreadStore()
const opening = ref(false)
let active = true
function load(more = false) {
  void state.load(more).then(() => { if (active && !more) void unreadState.refresh() }).catch(() => {})
}
watch(() => [props.category, auth.user?.id, auth.contentHidden], () => {
  state.reset()
  if (auth.user && !auth.contentHidden) load()
}, { immediate: true, flush: 'sync' })
watch(() => space.responseRead, item => { if (item) state.markSingle(item) }, { flush: 'sync' })
watch(() => space.notifications.map(item => item.id).join(','), (value, previous) => {
  if (props.preview && value !== previous) load()
})
watch(() => unreadState.lastRead, () => load())
onBeforeUnmount(() => { active = false; state.reset() })
async function open(item: Notification) {
  if (opening.value || reading.value) return
  opening.value = true
  try { await router.push(notificationLocation(route, item.id)); emit('navigate') }
  catch (cause) { if (active) error.value = errorMessage(cause) }
  finally { if (active) opening.value = false }
}
</script>

<template>
  <section aria-label="合并回应通知" :aria-busy="loading">
    <div v-if="!preview" class="section-heading flex-wrap gap-3">
      <span class="field-hint">{{ unread ? `${unread} 条还没读的回应` : '所有回应' }}</span>
      <button type="button" class="text-link" :disabled="loading || reading || opening" @click="load()"><RefreshCw :size="14" aria-hidden="true" />刷新通知</button>
      <span class="field-hint">打开具体内容后自动已读</span>
    </div>
    <p v-if="!preview" class="field-hint mb-4">同一记录当天的回应合并展示，展开可查看每条回应。</p>
    <p v-if="error" class="error-text mb-4" role="alert">{{ error }} <button type="button" class="text-link" :disabled="loading || reading" @click="load(retryMore)">重试加载回应</button></p>
    <p :aria-busy="loading" v-if="loading && !items.length" class="loading" role="status"><LoaderCircle :size="18" class="spinner" />正在取回回应…</p>
    <div v-if="items.length" class="paper-panel overflow-hidden">
      <NotificationGroupItem v-for="group in (preview ? items.slice(0, 3) : items)" :key="group.id" :group="group" :category="category" :busy="opening || reading" :preview="preview" @open="open" />
    </div>
    <ListContinuation v-if="!preview" :enabled="hasMore && !error && !reading && !opening" :loading="loading && !!items.length" label="加载更多回应" @more="load(true)" />
    <EmptyState v-if="loaded && !loading && !error && !items.length" title="暂时没有新回应" text="朋友的评论和回忆补充会出现在这里。" />
  </section>
</template>
