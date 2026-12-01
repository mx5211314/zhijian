import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useAuthStore } from './auth'
import { recentSearch } from '../lib/recent-search'
import { errorMessage } from '../lib/api'

export const useRecentSearchStore = defineStore('recent-search', () => {
  const auth = useAuthStore()
  const keywords = ref<string[]>([]), error = ref(''), busy = ref(false)
  let owner: number | undefined, generation = 0, revision = 0, loaded = false
  let controller = new AbortController()
  let queue = Promise.resolve()
  let retry: (() => Promise<void>) | undefined
  watch(() => [auth.user?.id, auth.contentHidden] as const, ([id, hidden]) => {
    generation++; revision++; controller.abort(); controller = new AbortController()
    owner = hidden ? undefined : id
    keywords.value = []; error.value = ''; busy.value = false; loaded = false
    queue = Promise.resolve(); retry = undefined
  }, { immediate: true, flush: 'sync' })

  async function load() {
    if (!owner || loaded || busy.value) return
    const session = generation, request = ++revision
    try {
      const result = await recentSearch.list(controller.signal)
      if (session === generation && request === revision) { keywords.value = result; loaded = true; error.value = '' }
    } catch (cause) {
      if (session === generation && request === revision) { error.value = errorMessage(cause); retry = load }
    }
  }
  function mutate(operation: (signal: AbortSignal) => Promise<string[]>) {
    if (!owner) return Promise.resolve()
    const session = generation
    revision++; busy.value = true; error.value = ''
    const task = queue.then(async () => {
      if (session !== generation) return
      try {
        const result = await operation(controller.signal)
        if (session === generation) { keywords.value = result; loaded = true; error.value = ''; retry = undefined }
      } catch (cause) {
        if (session === generation) { error.value = errorMessage(cause); retry = () => mutate(operation) }
      }
    })
    queue = task
    void task.then(() => { if (session === generation && queue === task) busy.value = false })
    return task
  }
  function remember(value: string) {
    const keyword = value.trim().slice(0, 100)
    if (!keyword || (loaded && !busy.value && keywords.value[0] === keyword)) return Promise.resolve()
    return mutate(signal => recentSearch.remember(keyword, signal))
  }
  const forget = (keyword?: string) => mutate(signal => recentSearch.forget(keyword, signal))
  const retryFailed = () => retry?.()
  return { keywords, error, busy, load, remember, forget, retryFailed }
})
