import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api, errorMessage } from '../lib/api'
import type { JoinRequestSummary } from '../types'

export const useJoinRequestStore = defineStore('join-requests', () => {
  const summary = ref<JoinRequestSummary>({
    pendingCount: 0,
    resultCount: 0,
    pending: [],
    results: [],
  })
  const loading = ref(false),
    error = ref('')
  const total = computed(() => summary.value.pendingCount + summary.value.resultCount)
  let generation = 0
  async function load() {
    const request = ++generation
    loading.value = true
    error.value = ''
    try {
      const result = await api.joinSummary()
      if (request === generation) summary.value = result
    } catch (cause) {
      if (request === generation) error.value = errorMessage(cause)
    } finally {
      if (request === generation) loading.value = false
    }
  }
  function reset() {
    generation++
    summary.value = { pendingCount: 0, resultCount: 0, pending: [], results: [] }
    loading.value = false
    error.value = ''
  }
  return { summary, total, loading, error, load, reset }
})
