import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { api, errorMessage } from '../lib/api'
import { afterListPaint } from '../lib/list-loading'
import { useAuthStore } from './auth'
import type { HomepagePreferences, HomepageRecentPost } from '../types'
import { businessActivityEnabled } from '../lib/business-activity'

const defaults = (): HomepagePreferences => ({ favoriteCircleIds: [], circleId: null, kind: 'ALL', density: 'COMPACT' })

export const useHomepageStore = defineStore('homepage', () => {
  const auth = useAuthStore()
  const preferences = ref<HomepagePreferences>(defaults())
  const recent = ref<HomepageRecentPost[]>([])
  const loading = ref(false)
  const saving = ref(false)
  const error = ref('')
  const notice = ref('')
  const ready = ref(false)
  const favorites = computed(() => new Set(preferences.value.favoriteCircleIds))
  let version = 0
  let editVersion = 0
  let recentVersion = 0
  let saveQueue: Promise<void> = Promise.resolve()
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let noticeTimer: ReturnType<typeof setTimeout> | undefined

  async function load() {
    const id = ++version
    const request = ++recentVersion
    const userId = auth.user?.id
    if (!userId || auth.contentHidden || !businessActivityEnabled.value) return
    loading.value = true
    ready.value = false
    error.value = ''
    try {
      const prefs = await api.homepagePreferences()
      if (id !== version || auth.user?.id !== userId || auth.contentHidden) return
      preferences.value = { ...defaults(), ...prefs }
      ready.value = true
      // 最近浏览是次要内容，不阻塞偏好恢复及首屏列表。
      void afterListPaint().then(async () => {
        if (id !== version || auth.user?.id !== userId || auth.contentHidden || request !== recentVersion) return
        try {
          const items = await api.homepageRecent()
          if (id === version && auth.user?.id === userId && !auth.contentHidden && request === recentVersion) recent.value = items
        } catch {
          // 摘要失败不影响已经恢复的首页偏好。
        }
      })
    } catch (cause) {
      if (id === version) error.value = errorMessage(cause)
    } finally {
      if (id === version) loading.value = false
    }
  }

  function scheduleSave() {
    if (!ready.value || !auth.user || auth.contentHidden) return
    editVersion++
    notice.value = ''
    clearTimeout(noticeTimer)
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      const id = version, edit = editVersion, userId = auth.user?.id
      const snapshot = { ...preferences.value, favoriteCircleIds: [...preferences.value.favoriteCircleIds] }
      // 顺序保存快照，避免快速切换时较旧的请求最后覆盖服务端偏好。
      saveQueue = saveQueue.then(async () => {
        if (id !== version || auth.user?.id !== userId || auth.contentHidden || edit !== editVersion) return
        saving.value = true
        error.value = ''
        try {
          const result = await api.saveHomepagePreferences(snapshot)
          if (id !== version || auth.user?.id !== userId || auth.contentHidden || edit !== editVersion) return
          preferences.value = { ...defaults(), ...result }
          notice.value = '首页偏好已保存'
          noticeTimer = setTimeout(() => { notice.value = '' }, 2200)
        } catch (cause) {
          if (id === version && edit === editVersion) error.value = errorMessage(cause)
        } finally {
          if (id === version) saving.value = false
        }
      })
    }, 260)
  }

  function toggleFavorite(circleId: number) {
    if (!ready.value || !auth.user || auth.contentHidden) return
    const ids = preferences.value.favoriteCircleIds
    preferences.value = { ...preferences.value, favoriteCircleIds: ids.includes(circleId) ? ids.filter((id) => id !== circleId) : [...ids, circleId].slice(-100) }
    scheduleSave()
  }

  function setFilter(value: Partial<Pick<HomepagePreferences, 'circleId' | 'kind' | 'density'>>) {
    if (!ready.value || !auth.user || auth.contentHidden) return
    preferences.value = { ...preferences.value, ...value }
    scheduleSave()
  }

  async function record(postId: number) {
    const userId = auth.user?.id
    const id = version, request = ++recentVersion
    if (!userId || auth.contentHidden || !businessActivityEnabled.value) return
    try {
      await api.recordHomepageRecent(postId)
      if (id !== version || auth.user?.id !== userId || auth.contentHidden) return
      const items = await api.homepageRecent()
      if (id === version && request === recentVersion && auth.user?.id === userId && !auth.contentHidden) recent.value = items
    } catch {
      // 浏览记录为可选体验，不影响已成功打开的正文。
    }
  }

  async function refreshRecent() {
    const userId = auth.user?.id, id = version, request = ++recentVersion
    if (!userId || auth.contentHidden || !businessActivityEnabled.value) return
    // 权限发生变化时先移除旧摘要，刷新失败也不重新展示失效内容。
    recent.value = []
    try {
      const items = await api.homepageRecent()
      if (id === version && request === recentVersion && auth.user?.id === userId && !auth.contentHidden) recent.value = items
    } catch {
      // 业务操作已完成，最近浏览刷新失败不影响操作结果。
    }
  }

  watch([() => auth.user?.id, () => auth.contentHidden, () => businessActivityEnabled.value], ([userId, hidden, enabled]) => {
    version++
    recentVersion++
    editVersion++
    clearTimeout(saveTimer)
    clearTimeout(noticeTimer)
    saveQueue = Promise.resolve()
    preferences.value = defaults()
    recent.value = []
    error.value = ''
    notice.value = ''
    ready.value = false
    loading.value = false
    saving.value = false
    if (userId && !hidden && enabled) void load()
  }, { immediate: true, flush: 'sync' })

  onScopeDispose(() => {
    version++
    clearTimeout(saveTimer)
    clearTimeout(noticeTimer)
  })

  return { preferences, recent, loading, saving, error, notice, ready, favorites, load, scheduleSave, toggleFavorite, setFilter, record, refreshRecent }
})
