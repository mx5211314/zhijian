import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { notificationUnread, type CategoryReadResult, type NotificationCategory, type NotificationCounts } from '../lib/notification-unread'

const emptyCounts = (): NotificationCounts => ({ items: 0, capsules: 0, occasions: 0, requests: 0, announcements: 0, comments: 0, mentions: 0, contributions: 0, activities: 0, security: 0, responses: 0 })

export const useNotificationUnreadStore = defineStore('notification-unread', () => {
  const counts = ref(emptyCounts()), loaded = ref(false), error = ref(false)
  const marking = ref<NotificationCategory>(), lastRead = ref<CategoryReadResult>()
  const total = computed(() => Object.entries(counts.value).reduce((sum, [category, count]) => sum + (category === 'responses' ? 0 : count), 0))
  const responses = computed(() => counts.value.comments + counts.value.mentions + counts.value.contributions)
  let epoch = 0, serial = 0
  async function refresh() {
    if (marking.value) return
    const request = ++serial, owner = epoch
    try {
      const result = await notificationUnread.summary()
      if (request !== serial || owner !== epoch) return
      counts.value = { ...emptyCounts(), ...result.categories }
      counts.value.responses = counts.value.comments + counts.value.mentions + counts.value.contributions
      loaded.value = true
      error.value = false
    } catch {
      // 静默刷新失败保留最后一次成功计数，不弹提示、不打断输入。
      if (request === serial && owner === epoch) error.value = true
    }
  }
  async function readCategory(category: NotificationCategory) {
    if (marking.value) return
    const owner = epoch
    ++serial
    marking.value = category
    try {
      const result = await notificationUnread.read(category)
      if (owner !== epoch) return
      ++serial
      counts.value = { ...counts.value, [category]: Math.max(0, counts.value[category] - result.markedCount) }
      if (category === 'responses') {
        counts.value.comments = counts.value.mentions = counts.value.contributions = 0
      }
      counts.value.responses = counts.value.comments + counts.value.mentions + counts.value.contributions
      lastRead.value = result
      return result
    } finally {
      if (owner === epoch) {
        marking.value = undefined
        void refresh()
      }
    }
  }
  function reset() {
    epoch++; serial++
    counts.value = emptyCounts(); loaded.value = false; error.value = false
    marking.value = undefined; lastRead.value = undefined
  }
  return { counts, responses, total, loaded, error, marking, lastRead, refresh, readCategory, reset }
})
