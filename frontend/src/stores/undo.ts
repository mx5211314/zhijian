import { defineStore } from 'pinia'
import { onScopeDispose, shallowRef, watch } from 'vue'
import { errorMessage } from '../lib/api'
import { useAuthStore } from './auth'
import { useSpaceStore } from './space'

export const UNDO_MILLISECONDS = 10_000
export type UndoOffer = {
  key: string
  text: string
  ownerId: number
  expiresAt?: number
  undo: () => Promise<void>
}
type UndoItem = { id: number; key: string; text: string; expiresAt: number; pending: boolean; error: string }

/** 撤销入口与普通消息独立，路由跳转和连续操作不会覆盖尚可撤销的动作。 */
export const useUndoStore = defineStore('undo', () => {
  const auth = useAuthStore(), space = useSpaceStore()
  const items = shallowRef<UndoItem[]>([])
  const actions = new Map<number, () => Promise<void>>()
  const timers = new Map<number, ReturnType<typeof setTimeout>>()
  let serial = 0

  function remove(id: number) {
    clearTimeout(timers.get(id))
    timers.delete(id)
    actions.delete(id)
    items.value = items.value.filter((item) => item.id !== id)
  }
  function reset() {
    for (const id of actions.keys()) remove(id)
  }
  function invalidate(key: string) {
    items.value.filter((item) => item.key === key).forEach((item) => remove(item.id))
  }
  function offer(options: UndoOffer) {
    if (options.ownerId !== auth.user?.id || auth.contentHidden) return
    invalidate(options.key)
    const expiresAt = Math.min(options.expiresAt ?? Infinity, Date.now() + UNDO_MILLISECONDS)
    if (expiresAt <= Date.now()) return
    const item: UndoItem = { id: ++serial, key: options.key, text: options.text, expiresAt, pending: false, error: '' }
    items.value = [...items.value, item]
    actions.set(item.id, options.undo)
    timers.set(item.id, setTimeout(() => {
      if (!items.value.find((current) => current.id === item.id)?.pending) remove(item.id)
    }, expiresAt - Date.now()))
  }
  function update(id: number, patch: Partial<UndoItem>) {
    items.value = items.value.map((item) => item.id === id ? { ...item, ...patch } : item)
  }
  async function undo(id: number) {
    const item = items.value.find((current) => current.id === id), action = actions.get(id)
    if (!item || !action || item.pending) return
    if (item.expiresAt <= Date.now()) { remove(id); return }
    update(id, { pending: true, error: '' })
    try {
      await action()
      if (!actions.has(id)) return
      remove(id)
      space.message('已撤销，内容已恢复')
    } catch (cause) {
      if (!actions.has(id)) return
      if (item.expiresAt <= Date.now()) {
        remove(id)
        space.message('未能撤销：' + errorMessage(cause), true)
      } else update(id, { error: errorMessage(cause), pending: false })
    }
  }
  watch([() => auth.user?.id, () => auth.contentHidden], reset, { flush: 'sync' })
  onScopeDispose(reset)
  return { items, offer, invalidate, undo, reset }
})
