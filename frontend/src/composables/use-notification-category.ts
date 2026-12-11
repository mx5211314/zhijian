import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { errorMessage } from '../lib/api'
import { accessLost, mergePage } from '../lib/list-loading'
import { useNotificationUnreadStore } from '../stores/notification-unread'
import {
  notificationCategories,
  type CategoryItem,
  type NotificationCategory,
} from '../lib/notification-categories'

/** 分类独立分页，不将全局通知预览的首屏当作完整分类结果。 */
export function useNotificationCategory(category: Ref<NotificationCategory>) {
  const unreadStore = useNotificationUnreadStore()
  watch(() => unreadStore.lastRead, result => {
    if (!result || result.category !== category.value) return
    const selected = new Set(result.ids)
    result.ids.forEach(id => locallyRead.add(id))
    items.value = items.value.map(item => selected.has(item.id) ? { ...item, read: true } : item)
    unread.value = Math.max(0, unread.value - result.markedCount)
  }, { flush: 'sync' })
  const items = ref<CategoryItem[]>([]),
    cursor = ref<number>(),
    unread = ref(0)
  const loading = ref(false),
    loaded = ref(false),
    reading = ref(false),
    error = ref('')
  const retryMore = ref(false)
  let controller: AbortController | undefined,
    generation = 0,
    disposed = false
  const locallyRead = new Set<number>()
  async function load(more = false) {
    if (disposed || (more && (loading.value || !cursor.value))) return
    controller?.abort()
    const request = new AbortController(),
      version = generation
    controller = request
    retryMore.value = more
    loading.value = true
    error.value = ''
    try {
      const page = await notificationCategories.page(
        category.value,
        more ? cursor.value : undefined,
        request.signal,
      )
      if (disposed || request.signal.aborted || generation !== version) return
      const rows = page.items.map((item) =>
        locallyRead.has(item.id) ? { ...item, read: true } : item,
      )
      items.value = more ? mergePage(items.value, rows) : rows
      cursor.value = page.nextCursor ?? undefined
      unread.value = Math.max(
        0,
        page.unreadCount -
          page.items.filter((item) => !item.read && locallyRead.has(item.id)).length,
      )
      loaded.value = true
    } catch (cause) {
      if (disposed || request.signal.aborted || generation !== version) return
      if (accessLost(cause)) {
        items.value = []
        cursor.value = undefined
        unread.value = 0
      }
      error.value = errorMessage(cause)
    } finally {
      if (!disposed && !request.signal.aborted && generation === version) loading.value = false
    }
  }
  async function read(ids: number[]) {
    const selectedCategory = category.value,
      version = generation
    reading.value = true
    error.value = ''
    try {
      for (let offset = 0; offset < ids.length; offset += 80) {
        if (disposed || version !== generation) return false
        const batch = ids.slice(offset, offset + 80)
        await notificationCategories.read(selectedCategory, batch)
        if (disposed || version !== generation) return false
        const selected = new Set(batch)
        const count = items.value.filter((item) => selected.has(item.id) && !item.read).length
        batch.forEach((id) => locallyRead.add(id))
        items.value = items.value.map((item) =>
          selected.has(item.id) ? { ...item, read: true } : item,
        )
        unread.value = Math.max(0, unread.value - count)
      }
      return true
    } catch (cause) {
      if (!disposed && version === generation) error.value = errorMessage(cause)
      return false
    } finally {
      if (!disposed && version === generation) reading.value = false
    }
  }
  watch(
    category,
    () => {
      generation++
      controller?.abort()
      locallyRead.clear()
      items.value = []
      cursor.value = undefined
      unread.value = 0
      loading.value = loaded.value = reading.value = false
      retryMore.value = false
      void load()
    },
    { immediate: true, flush: 'sync' },
  )
  onScopeDispose(() => {
    disposed = true
    generation++
    controller?.abort()
  })
  return { items, cursor, unread, loading, loaded, reading, error, retryMore, load, read }
}
