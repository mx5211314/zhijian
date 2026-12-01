<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { ShieldAlert } from '@lucide/vue'
import { accountDevices, type SecuritySummary } from '../lib/account-devices'

const summary = ref<SecuritySummary>(),
  checking = ref(false)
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
    v-if="summary?.unreadCount"
    class="account-security-notice paper-panel p-4 mb-5 flex gap-3 items-start border-l-4 border-l-[#b27a47]"
    aria-label="账号安全提醒"
    role="status"
  >
    <ShieldAlert :size="19" class="shrink-0 mt-0.5 text-[#906038]" aria-hidden="true" />
    <div class="min-w-0">
      <p class="text-[13px] font-medium">你有 {{ summary.unreadCount }} 条账号安全提醒</p>
      <p class="field-hint mt-1 break-words">
        {{ summary.alerts[0]?.title }} · 请确认是否为本人操作。
      </p>
      <RouterLink class="text-link mt-2" to="/security#security-events">查看安全记录</RouterLink>
    </div>
  </aside>
</template>
