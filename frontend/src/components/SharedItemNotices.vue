<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { Bell, RefreshCw } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import { sharedItems, itemNoticeLabel, sharedItemAccessLost, type SharedItemNotice } from '../lib/shared-items'
import { fullDate, relativeDate } from '../lib/format'
import { useSharedItemNoticeStore } from '../stores/shared-item-notices'
import { useNotificationUnreadStore } from '../stores/notification-unread'

const props = defineProps<{ circleId?: number; compact?: boolean }>()
const noticeStore = useSharedItemNoticeStore()
const unreadStore = useNotificationUnreadStore()
watch(() => unreadStore.lastRead, result => {
  if (result?.category !== 'items') return
  const ids = new Set(result.ids)
  rows.value = rows.value.map(row => ids.has(row.id) ? { ...row, read: true } : row)
}, { flush: 'sync' })
const rows = ref<SharedItemNotice[]>([]), loading = ref(false), error = ref(''), marking = ref<number>()
let serial = 0, controller: AbortController | undefined
async function load() {
  const request = ++serial
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  try {
    const result = await sharedItems.notices(props.circleId, controller.signal)
    if (request !== serial) return
    rows.value = result
    error.value = ''
  } catch (cause) {
    if (request !== serial) return
    if (sharedItemAccessLost(cause)) rows.value = []
    error.value = errorMessage(cause)
  } finally { if (request === serial) loading.value = false }
}
async function mark(row: SharedItemNotice) {
  const request = serial
  marking.value = row.id
  try {
    await sharedItems.readNotice(row.id)
    if (request === serial) { row.read = true; void noticeStore.load() }
  } catch (cause) {
    if (request !== serial) return
    error.value = errorMessage(cause)
    if (sharedItemAccessLost(cause)) rows.value = rows.value.filter(r => r.id !== row.id)
  } finally { if (request === serial) marking.value = undefined }
}
watch(() => props.circleId, () => { rows.value = []; void load() }, { immediate: true })
const interval = setInterval(() => { if (!document.hidden) void load() }, 60000)
onBeforeUnmount(() => { serial++; controller?.abort(); clearInterval(interval) })
</script>
<template>
  <section v-if="!compact || rows.some(row => !row.read) || error" class="shared-notices" aria-label="借还提醒">
    <div class="flex items-center justify-between gap-3">
      <h2 class="flex items-center gap-2 text-sm font-semibold"><Bell :size="16" aria-hidden="true" />借还提醒</h2>
      <button type="button" class="text-link" :disabled="loading" @click="load"><RefreshCw :size="13" aria-hidden="true" />刷新提醒</button>
    </div>
    <p v-if="error" role="alert" class="shared-error">{{ error }}</p>
    <p v-if="!rows.length && !error" class="mt-3 text-sm text-muted">{{ loading ? '正在查看提醒…' : '暂时没有借还提醒。' }}</p>
    <ul class="shared-notice-list">
      <li v-for="row in (compact ? rows.filter(n => !n.read).slice(0, 4) : rows)" :key="row.id">
        <RouterLink :to="{ path: '/circles/' + row.circleId, query: { tab: 'items', item: String(row.itemId) } }" @click="mark(row)">
          <span v-if="!row.read" class="shared-unread" aria-label="未读"></span>
          <strong>{{ row.itemName }}</strong><span>{{ itemNoticeLabel[row.kind] || '借还状态有更新' }}</span>
          <span v-if="row.dueOn">{{ fullDate(row.dueOn) }}</span>
          <small>{{ relativeDate(row.createdAt) }}</small>
        </RouterLink>
        <button v-if="!row.read" type="button" class="text-link" :disabled="marking === row.id" @click="mark(row)">标记已读</button>
      </li>
    </ul>
  </section>
</template>
