<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ChevronDown, LoaderCircle, MessageCircle, Users } from '@lucide/vue'
import Avatar from './Avatar.vue'
import { relativeDate } from '../lib/format'
import { interactionLabel } from '../lib/circle-interactions'
import { errorMessage } from '../lib/api'
import { accessLost } from '../lib/list-loading'
import { notificationGroupLabel, notificationGroups, type NotificationGroup } from '../lib/notification-groups'
import type { Notification } from '../types'
import type { InteractionCategory } from '../lib/notification-categories'
import { useSpaceStore } from '../stores/space'

const props = defineProps<{ group: NotificationGroup; busy: boolean; preview?: boolean; category?: InteractionCategory }>()
const emit = defineEmits<{ open: [item: Notification, groupId?: number] }>()
const expanded = ref(false), loading = ref(false), error = ref('')
const items = ref<Notification[]>([]), cursor = ref<number>()
const retryMore = ref(false)
const space = useSpaceStore()
watch(() => space.responseRead, item => {
  if (item) items.value = items.value.map(row => row.id === item.id ? { ...row, read: true } : row)
}, { flush: 'sync' })
let controller: AbortController | undefined
async function load(more = false) {
  if (loading.value) return
  controller?.abort(); controller = new AbortController()
  const current = controller
  retryMore.value = more
  loading.value = true; error.value = ''
  try {
    const page = await notificationGroups.items(props.group.id, more ? cursor.value : undefined, current.signal, props.category)
    if (current.signal.aborted) return
    items.value = [...new Map([...(more ? items.value : []), ...page.items].map(item => [item.id, item])).values()]
    cursor.value = page.nextCursor ?? undefined
  } catch (cause) {
    if (current.signal.aborted) return
    if (accessLost(cause)) { items.value = []; cursor.value = undefined }
    error.value = errorMessage(cause)
  } finally { if (!current.signal.aborted) loading.value = false }
}
function toggle() {
  expanded.value = !expanded.value
  if (expanded.value) void load()
  else { controller?.abort(); loading.value = false }
}
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <article class="response-group" :data-notification-group="group.id">
    <button type="button" :class="[preview ? 'notice-preview-item' : 'notification-item', { unread: group.unreadCount > 0 }]"
      :disabled="busy" :data-notification-id="group.latest.id" @click="emit('open', group.latest, group.id)">
      <Avatar :user="group.actors[0] ?? group.latest.actor" :size="preview ? 34 : 38" />
      <span class="response-group-content">
        <strong class="response-group-title">{{ notificationGroupLabel(group) }}</strong>
        <span class="response-group-body">{{ group.latest.body }}</span>
        <span class="response-group-meta">
          <Users v-if="group.count > 1 || group.latest.kind === 'CONTRIBUTION'" :size="12" aria-hidden="true" /><MessageCircle v-else :size="12" aria-hidden="true" />
          <span class="response-group-post">{{ group.latest.postTitle }}</span>
          <span>{{ relativeDate(group.latest.createdAt) }}</span>
        </span>
      </span>
      <i v-if="group.unreadCount" class="response-group-dot" aria-label="未读" />
    </button>
    <template v-if="!preview && group.count > 1">
      <button type="button" class="response-group-toggle text-link" :aria-expanded="expanded" :aria-controls="'response-details-' + group.id" @click="toggle">
        {{ expanded ? '收起回应' : `查看 ${group.count} 条回应` }}<ChevronDown :size="14" aria-hidden="true" />
      </button>
      <section v-if="expanded" :id="'response-details-' + group.id" class="response-group-details" aria-label="回应明细" :aria-busy="loading">
        <button v-for="item in items" :key="item.id" type="button" class="response-detail" :data-notification-id="item.id" :disabled="busy" @click="emit('open', item)">
          <Avatar :user="item.actor" :size="28" /><span class="response-detail-content"><strong>{{ item.actor.displayName }} {{ interactionLabel(item) }}</strong><span>{{ item.body }}</span><small>{{ relativeDate(item.createdAt) }}</small></span>
        </button>
        <p :aria-busy="loading" v-if="loading" role="status"><LoaderCircle :size="14" class="spinner" />正在取回回应…</p>
        <p v-if="error" class="error-text" role="alert">{{ error }}</p>
        <button v-if="error || cursor" type="button" class="button button-small" :disabled="loading" @click="load(error ? retryMore : true)">{{ error ? '重试加载回应' : '加载更早回应' }}</button>
      </section>
    </template>
  </article>
</template>

<style scoped>
.response-group + .response-group { border-top: 1px solid var(--theme-line); }
.response-group-content { flex: 1; min-width: 0; text-align: left; }
.response-group-title { display: block; font-size: 14px; font-weight: 500; color: var(--theme-ink); overflow-wrap: anywhere; }
.response-group-body { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; margin-top: 6px; color: var(--theme-muted); font-size: 13px; overflow-wrap: anywhere; }
.response-group-meta { display: flex; align-items: center; gap: 8px; margin-top: 8px; color: var(--theme-muted); font-size: 12px; }
.response-group-meta > :last-child { flex-shrink: 0; margin-left: auto; }
.response-group-post { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.response-group-dot { display: block; width: 6px; height: 6px; margin-top: 8px; border-radius: 50%; background: var(--theme-accent); flex-shrink: 0; }
.response-group-toggle { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; width: 100%; font-size: 12px; color: var(--theme-muted); }
.response-group-details { padding: 0 16px 14px; }
.response-detail { display: flex; gap: 10px; width: 100%; text-align: left; padding: 10px 0; border-top: 1px solid var(--theme-line); }
.response-detail > .avatar { flex: 0 0 28px; }
.response-detail-content { min-width: 0; flex: 1; }
.response-detail-content > strong, .response-detail-content > span, .response-detail-content > small { display: block; font-size: 13px; overflow-wrap: anywhere; }
.response-detail-content > strong { color: var(--theme-ink); font-weight: 500; }
.response-detail-content > span { margin-top: 4px; color: var(--theme-ink); white-space: pre-wrap; }
.response-detail-content > small { margin-top: 4px; font-size: 12px; color: var(--theme-muted); }
</style>
