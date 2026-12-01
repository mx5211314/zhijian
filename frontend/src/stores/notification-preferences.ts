import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { notificationPreferences, type NotificationAttention } from '../lib/notification-preferences'

export const useNotificationPreferenceStore = defineStore('notification-preferences', () => {
  const attention = ref<NotificationAttention>({ responseIds: [], occasionIds: [], announcementCount: 0 })
  const loaded = ref(false)
  const error = ref(false)
  let generation = 0
  const total = computed(() => attention.value.responseIds.length + attention.value.occasionIds.length + attention.value.announcementCount)
  async function refresh() {
    const request = ++generation
    try {
      const result = await notificationPreferences.attention()
      if (request !== generation) return
      attention.value = result
      loaded.value = true
      error.value = false
    } catch {
      if (request !== generation) return
      // 无法验证提醒资格时收起角标，消息列表仍由原有模块提供。
      attention.value = { responseIds: [], occasionIds: [], announcementCount: 0 }
      error.value = true
    }
  }
  function reset() {
    generation++
    attention.value = { responseIds: [], occasionIds: [], announcementCount: 0 }
    loaded.value = false
    error.value = false
  }
  return { attention, loaded, error, total, refresh, reset }
})
