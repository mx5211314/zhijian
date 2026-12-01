import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { api, errorMessage } from '../lib/api'
import type { OccasionNotice } from '../types'
export const useOccasionStore = defineStore('occasions', () => {
  const items = ref<OccasionNotice[]>([]), loading = ref(false), error = ref('')
  const unread = computed(() => items.value.filter(item => !item.read).length)
  let serial = 0
  async function load() {
    const request = ++serial
    loading.value = true; error.value = ''
    try {
      const result = await api.occasionNotices()
      if (request === serial) items.value = result
    } catch (cause) { if (request === serial) { items.value = []; error.value = errorMessage(cause) } }
    finally { if (request === serial) loading.value = false }
  }
  async function read(ids: number[]) {
    const request = serial
    await api.readOccasionNotices(ids)
    if (request === serial) {
      const set = new Set(ids)
      items.value = items.value.map(item => set.has(item.id) ? { ...item, read: true } : item)
    }
  }
  function reset() { serial++; items.value = []; error.value = ''; loading.value = false }
  return { items, loading, error, unread, load, read, reset }
})
