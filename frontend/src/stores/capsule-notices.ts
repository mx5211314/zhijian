import { computed, onScopeDispose, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from './auth'
import { capsules, type CapsuleNotice } from '../lib/capsules'
import { errorMessage } from '../lib/api'
import { businessActivityEnabled } from '../lib/business-activity'

export const useCapsuleNoticeStore = defineStore('capsule-notices', () => {
  const auth = useAuthStore(), items = ref<CapsuleNotice[]>([]), loading = ref(false), error = ref('')
  const unread = computed(() => items.value.filter(item => !item.read).length)
  let serial = 0, timer: ReturnType<typeof setInterval> | undefined
  async function load() {
    if (!auth.user || auth.contentHidden || !businessActivityEnabled.value) return
    const request = ++serial; loading.value = true; error.value = ''
    try { const result = await capsules.notices(); if (request === serial) items.value = result }
    catch (cause) { if (request === serial) { items.value = []; error.value = errorMessage(cause) } }
    finally { if (request === serial) loading.value = false }
  }
  async function read(ids: number[]) {
    const request = serial
    await capsules.read(ids)
    if (request === serial) { const selected = new Set(ids); items.value = items.value.map(item => selected.has(item.id) ? { ...item, read: true } : item) }
  }
  function reset() { serial++; items.value = []; error.value = ''; loading.value = false }
  watch([() => auth.user?.id, () => auth.contentHidden, () => businessActivityEnabled.value], ([id, hidden, enabled]) => {
    clearInterval(timer); reset()
    if (!id || hidden || !enabled) return
    void load(); timer = setInterval(() => { if (!document.hidden) void load() }, 30000)
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => { clearInterval(timer); reset() })
  return { items, loading, error, unread, load, read, reset }
})
