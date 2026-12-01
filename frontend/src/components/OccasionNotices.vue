<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CalendarDays, CheckCheck, RefreshCw } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { relativeDate } from '../lib/format'
import { useOccasionStore } from '../stores/occasions'
import { useNotificationUnreadStore } from '../stores/notification-unread'
import type { OccasionNotice } from '../types'
const props = defineProps<{ preview?: boolean }>()
const emit = defineEmits<{ navigate: [] }>()
const store = useOccasionStore(), router = useRouter(), busy = ref(false), error = ref('')
const unreadStore = useNotificationUnreadStore()
const rows = computed(() => store.items.filter(item => item.kind !== 'ACTIVITY_RSVP'))
const unread = computed(() => rows.value.filter(item => !item.read).length)
onMounted(() => void store.load())
const labels: Record<OccasionNotice['kind'], string> = { ACTIVITY_CHANGED: '活动有变更', ACTIVITY_CANCELLED: '活动已取消', ACTIVITY_REMINDER: '活动开始提醒', ANNIVERSARY_REMINDER: '纪念日提醒', ACTIVITY_RSVP: '活动报名有更新' }
async function open(item: OccasionNotice) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try {
    if (item.activityId) await api.activity(item.circleId, item.activityId)
    else if (item.anniversaryId) await api.anniversary(item.circleId, item.anniversaryId)
    else return
    await store.read([item.id])
    await router.push({ path: `/circles/${item.circleId}`, query: item.activityId ? { tab: 'activities', activity: String(item.activityId) } : { tab: 'anniversaries', anniversary: String(item.anniversaryId) } })
    emit('navigate')
  } catch (cause) { error.value = errorMessage(cause); void store.load() }
  finally { busy.value = false }
}
async function readAll() {
  if (busy.value || store.loading) return
  busy.value = true; error.value = ''
  try { await unreadStore.readCategory('occasions') }
  catch (cause) { error.value = errorMessage(cause) }
  finally { busy.value = false }
}
</script>
<template>
  <section class="occasion-notices" aria-label="活动与纪念日通知">
    <div class="occasion-toolbar"><span>{{ unread ? `${unread} 条未读提醒` : '活动变更与纪念日提醒' }}</span><button type="button" class="text-link" :disabled="store.loading" @click="store.load"><RefreshCw :size="14" />刷新提醒</button><button v-if="unread && !props.preview" type="button" class="text-link" :disabled="busy || store.loading" @click="readAll"><CheckCheck :size="14" />全部标为已读</button></div>
    <p v-if="error || store.error" class="error-text" role="alert">{{ error || store.error }}</p>
    <p :aria-busy="store.loading" v-if="store.loading && !rows.length" class="loading" role="status">正在查看提醒…</p>
    <button v-for="item in props.preview ? rows.slice(0, 3) : rows" :key="item.id" type="button" class="occasion-notice-item" :class="{ unread: !item.read }" :disabled="busy" @click="open(item)">
      <CalendarDays :size="20" aria-hidden="true" /><span><small>{{ labels[item.kind] }} · {{ relativeDate(item.createdAt) }}</small><strong>{{ item.title }}</strong><span>{{ item.body }}</span></span><i v-if="!item.read" aria-label="未读" />
    </button>
    <p v-if="!store.loading && !store.error && !rows.length" class="notice-preview-empty">这里会留住活动的新安排，和你订阅的纪念日提醒。</p>
  </section>
</template>
