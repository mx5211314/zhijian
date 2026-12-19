<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ShieldAlert, X } from '@lucide/vue'
import { accountDevices, type SecuritySummary } from '../lib/account-devices'

const route = useRoute()
const onSecurityPage = computed(() => route.path === '/security')
const summary = ref<SecuritySummary>(),
  checking = ref(false)
// 暂时收起不等于已读；新提醒或未读状态变化后重新提示。
const dismissed = ref('')
const batch = computed(() =>
  JSON.stringify([
    summary.value?.latestId,
    summary.value?.unreadCount,
    summary.value?.alerts.map((item) => item.id),
  ]),
)
const visible = computed(() => !!summary.value?.unreadCount && dismissed.value !== batch.value)
let timer: ReturnType<typeof setInterval> | undefined
let disposed = false
let refreshPending = false
async function refresh() {
  if (disposed) return
  refreshPending = true
  if (checking.value || document.visibilityState === 'hidden') return
  refreshPending = false
  checking.value = true
  try {
    const result = await accountDevices.summary()
    if (!disposed && !refreshPending) summary.value = result
  } catch {
    // 网络失败保留已有提醒，下一次聚焦或定时检查继续读取。
  } finally {
    checking.value = false
    if (refreshPending && !disposed) void refresh()
  }
}
onMounted(() => {
  void refresh()
  timer = setInterval(() => void refresh(), 30_000)
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('between:security-read', refresh)
  window.addEventListener('between:security-updated', refresh)
})
onBeforeUnmount(() => {
  disposed = true
  clearInterval(timer)
  window.removeEventListener('focus', refresh)
  document.removeEventListener('visibilitychange', refresh)
  window.removeEventListener('between:security-read', refresh)
  window.removeEventListener('between:security-updated', refresh)
})
</script>

<template>
  <aside
    v-if="visible && summary"
    class="account-security-notice paper-panel flex gap-2 items-center"
    aria-label="账号安全提醒"
  >
    <ShieldAlert :size="19" class="shrink-0 text-[var(--theme-warning)]" aria-hidden="true" />
    <div class="account-security-copy min-w-0 flex-1">
      <p class="text-[13px] font-medium" role="status" aria-atomic="true">
        你有 {{ summary.unreadCount }} 条账号安全提醒
      </p>
      <a v-if="onSecurityPage" class="text-link" href="#security-events">定位到下方记录 ↓</a>
      <RouterLink v-else class="text-link" to="/security#security-events" aria-label="查看并确认是否为本人操作"
        >查看<span class="long-notice-label">并确认是否为本人操作</span></RouterLink
      >
    </div>
    <button
      type="button"
      class="icon-button"
      aria-label="暂时收起安全提醒"
      @click="dismissed = batch"
    >
      <X :size="16" aria-hidden="true" />
    </button>
  </aside>
</template>
