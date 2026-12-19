<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Wrench } from '@lucide/vue'
import { maintenanceModes, siteOperations, type Maintenance } from '../lib/site-operations'
const status = ref<Pick<Maintenance, 'enabled' | 'mode' | 'message'>>()
let timer: ReturnType<typeof setInterval> | undefined,
  disposed = false,
  pending = false
async function refresh() {
  if (pending || document.hidden) return
  pending = true
  try {
    const result = await siteOperations.status()
    if (!disposed) status.value = result
  } catch {
    /* 保留已知状态，下一轮继续查询。 */
  } finally {
    pending = false
  }
}
onMounted(() => {
  void refresh()
  timer = setInterval(() => void refresh(), 30000)
  window.addEventListener('between:maintenance-updated', refresh)
  window.addEventListener('focus', refresh)
})
onBeforeUnmount(() => {
  disposed = true
  clearInterval(timer)
  window.removeEventListener('between:maintenance-updated', refresh)
  window.removeEventListener('focus', refresh)
})
</script>
<template>
  <aside
    v-if="status?.enabled"
    class="site-maintenance-notice"
    role="status"
    aria-label="网站维护提示"
  >
    <Wrench :size="18" aria-hidden="true" />
    <div>
      <strong>网站维护中 · {{ maintenanceModes[status.mode] }}</strong>
      <p>{{ status.message }}</p>
    </div>
  </aside>
</template>
<style scoped>
.site-maintenance-notice {
  position: relative;
  z-index: 70;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 20px;
  background: var(--theme-warning-soft);
  border-bottom: 1px solid color-mix(in srgb, var(--theme-warning) 35%, var(--theme-line));
  color: var(--theme-warning);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.site-maintenance-notice svg {
  flex-shrink: 0;
  margin-top: 2px;
}
.site-maintenance-notice p {
  margin: 3px 0 0;
  font-size: 12px;
}
</style>
