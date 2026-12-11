import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { errorMessage } from '../lib/api'
import { accessLost } from '../lib/list-loading'
import { notificationGroupKey, notificationGroups, type NotificationGroup } from '../lib/notification-groups'
import type { InteractionCategory } from '../lib/notification-categories'
import { useAuthStore } from './auth'
import { useSpaceStore } from './space'
import type { Notification } from '../types'

export function createNotificationGroupState(category: () => InteractionCategory | undefined = () => undefined) {
  const items = ref<NotificationGroup[]>([])
  const cursor = ref<number>()
  const unread = ref(0), loading = ref(false), loaded = ref(false), error = ref('')
  const reading = ref(false)
  const hasMore = computed(() => !!cursor.value)
  const retryMore = ref(false)
  let controller: AbortController | undefined
  let generation = 0
  let readRevision = 0, owner = 0
  const individuallyRead = new Set<number>()

  /** 单条内容实际打开后只更新该条，保留组列表的分页和展开状态。 */
  function markSingle(item: Notification) {
    const selected = category()
    if ((selected === 'comments' && !['COMMENT', 'REPLY'].includes(item.kind)) ||
        (selected === 'mentions' && item.kind !== 'MENTION') ||
        (selected === 'contributions' && item.kind !== 'CONTRIBUTION')) return
    if (individuallyRead.has(item.id)) return
    individuallyRead.add(item.id)
    cancel()
    readRevision++
    const key = notificationGroupKey({ latest: item } as NotificationGroup)
    let changed = false
    items.value = items.value.map(group => {
      if (notificationGroupKey(group) !== key || item.id > group.id || !group.unreadCount) return group
      changed = true
      return { ...group, unreadCount: Math.max(0, group.unreadCount - 1),
        latest: group.latest.id === item.id ? { ...group.latest, read: true } : group.latest }
    })
    if (changed) unread.value = Math.max(0, unread.value - 1)
  }

  function cancel() { controller?.abort(); generation++; loading.value = false }
  async function load(more = false): Promise<void> {
    if (more && (loading.value || !cursor.value)) return
    cancel()
    const current = new AbortController()
    controller = current
    retryMore.value = more
    const request = generation, revision = readRevision
    loading.value = true; error.value = ''
    try {
      const page = await notificationGroups.page(more ? cursor.value : undefined, current.signal, category())
      if (request !== generation || current.signal.aborted) return
      // 已读写入优先于旧的列表快照，重新取当前状态而不覆盖刚完成的操作。
      if (revision !== readRevision) { await load(); return }
      const merged = new Map<string, NotificationGroup>()
      for (const item of [...(more ? items.value : []), ...page.items]) {
        const key = notificationGroupKey(item), previous = merged.get(key)
        if (!previous || item.id >= previous.id) merged.set(key, item)
      }
      items.value = [...merged.values()].sort((a, b) => b.id - a.id)
      cursor.value = page.nextCursor ?? undefined
      unread.value = page.unreadCount; loaded.value = true
    } catch (cause) {
      if (request !== generation || current.signal.aborted) return
      if (accessLost(cause)) { items.value = []; cursor.value = undefined; unread.value = 0 }
      error.value = errorMessage(cause)
      throw cause
    } finally { if (request === generation) loading.value = false }
  }

  async function read(ids: number[]) {
    if (reading.value) return false
    const request = owner
    reading.value = true
    try {
      const selected = [...new Set(ids)]
      for (let offset = 0; offset < selected.length; offset += 80) {
        const batch = selected.slice(offset, offset + 80)
        const result = await notificationGroups.read(batch, category())
        if (request !== owner) return false
        readRevision++
        const snapshots = new Set(batch)
        items.value = items.value.map(item => snapshots.has(item.id)
          ? { ...item, unreadCount: 0, latest: { ...item.latest, read: true } } : item)
        unread.value = Math.max(0, unread.value - result.markedCount)
      }
      return true
    } finally { if (request === owner) reading.value = false }
  }

  function reset() { cancel(); owner++; readRevision++; individuallyRead.clear(); reading.value = false; items.value = []; cursor.value = undefined; unread.value = 0; loaded.value = false; error.value = ''; retryMore.value = false }
  return { items, cursor, unread, loading, loaded, error, reading, hasMore, retryMore, load, cancel, read, reset, markSingle }
}
export const useNotificationGroupStore = defineStore('notification-groups', () => {
  const state = createNotificationGroupState(), auth = useAuthStore()
  const space = useSpaceStore()
  watch(() => space.responseRead, item => { if (item) state.markSingle(item) }, { flush: 'sync' })
  watch(() => [auth.user?.id, auth.contentHidden], () => state.reset(), { flush: 'sync' })
  return state
})
