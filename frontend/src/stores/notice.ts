import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api, errorMessage } from '../lib/api'
import type { Announcement } from '../types'

/** 公告与管理能力独立加载，不阻断圈子和朋友互动。 */
export const useNoticeStore = defineStore('notice', () => {
  const items = ref<Announcement[]>([]),
    unread = ref(0),
    loading = ref(false),
    error = ref('')
  const canManage = ref(false),
    capabilityLoaded = ref(false),
    capabilityError = ref('')
  let serial = 0
  const hasUnread = computed(() => unread.value > 0)
  async function load() {
    const request = ++serial
    loading.value = true
    error.value = capabilityError.value = ''
    const [summary, capability] = await Promise.allSettled([
      api.announcementSummary(),
      api.adminCapabilities(),
    ])
    if (request !== serial) return
    if (summary.status === 'fulfilled') {
      items.value = summary.value.items
      unread.value = summary.value.unreadCount
    } else error.value = errorMessage(summary.reason)
    if (capability.status === 'fulfilled') {
      canManage.value = capability.value.canManage
      capabilityLoaded.value = true
    } else {
      canManage.value = false
      capabilityError.value = errorMessage(capability.reason)
    }
    loading.value = false
  }
  function markRead(id: number, revision: number) {
    const row = items.value.find((item) => item.id === id && item.revision === revision)
    if (row && !row.read) {
      row.read = true
      if (row.requiresAttention !== false) unread.value = Math.max(0, unread.value - 1)
    }
  }
  function reset() {
    serial++
    items.value = []
    unread.value = 0
    canManage.value = false
    capabilityLoaded.value = false
    capabilityError.value = ''
    error.value = ''
    loading.value = false
  }
  return {
    items,
    unread,
    hasUnread,
    canManage,
    capabilityLoaded,
    capabilityError,
    loading,
    error,
    load,
    markRead,
    reset,
  }
})
