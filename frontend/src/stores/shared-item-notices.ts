import { computed, onScopeDispose, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from './auth'
import { sharedItems, type SharedItemNotice } from '../lib/shared-items'
import { businessActivityEnabled } from '../lib/business-activity'

/** 未读提醒只保留当前登录者有权读取的结果，退出立即销毁。 */
export const useSharedItemNoticeStore = defineStore('shared-item-notices', () => {
  const auth = useAuthStore(), items = ref<SharedItemNotice[]>([])
  const unread = computed(() => items.value.filter(item => !item.read).length)
  let serial = 0, timer: ReturnType<typeof setInterval> | undefined
  async function load() {
    if (!auth.user || auth.contentHidden || !businessActivityEnabled.value) return
    const request = ++serial
    try { const result = await sharedItems.notices(); if (request === serial) items.value = result }
    catch { if (request === serial) items.value = [] }
  }
  function reset() { serial++; items.value = [] }
  watch([() => auth.user?.id, () => auth.contentHidden, () => businessActivityEnabled.value], ([id, hidden, enabled]) => {
    clearInterval(timer); reset()
    if (!id || hidden || !enabled) return
    void load(); timer = setInterval(() => { if (!document.hidden) void load() }, 30000)
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => { clearInterval(timer); reset() })
  return { items, unread, load, reset }
})
