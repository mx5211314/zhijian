import { computed, onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { isAxiosError } from 'axios'
import { useConfirmationStore } from '../stores/confirmation'
import { registerUnsavedEditor } from '../lib/unsaved-changes'

type SaveOptions = {
  snapshot: () => string
  active?: MaybeRefOrGetter<boolean>
  identity?: MaybeRefOrGetter<unknown>
  busy?: MaybeRefOrGetter<boolean>
  canRetry?: () => boolean
  retry: () => void | Promise<unknown>
}

export function useSaveState(options: SaveOptions) {
  const active = () => toValue(options.active) ?? true
  const baseline = ref(options.snapshot())
  const phase = ref<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const retryAvailable = ref(false)
  let submitted = baseline.value
  let recovered = false
  let networkFailure = false
  let disposed = false
  let session = 0
  const dirty = computed(() => active() && options.snapshot() !== baseline.value)
  const saving = computed(() => phase.value === 'saving')
  const busy = () => saving.value || !!toValue(options.busy)
  const status = computed(() => phase.value === 'saved' && dirty.value ? 'idle' : phase.value)

  function reset() {
    session++
    baseline.value = submitted = options.snapshot()
    phase.value = 'idle'
    retryAvailable.value = false
    recovered = networkFailure = false
  }
  watch(() => [active(), toValue(options.identity)], reset, { flush: 'post' })

  function start() {
    if (disposed || !active() || saving.value) return false
    submitted = options.snapshot()
    phase.value = 'saving'
    retryAvailable.value = false
    networkFailure = false
    recovered = typeof navigator !== 'undefined' && !navigator.onLine
    return true
  }
  function succeed(savedSnapshot = submitted) {
    if (disposed || !active() || !saving.value) return
    baseline.value = savedSnapshot
    phase.value = 'saved'
    retryAvailable.value = networkFailure = false
  }
  function fail(cause: unknown) {
    if (disposed || !active() || !saving.value) return
    phase.value = 'failed'
    networkFailure = (typeof navigator !== 'undefined' && !navigator.onLine) ||
      (isAxiosError(cause) && (!cause.response || [502, 503, 504].includes(cause.response.status)))
    retryAvailable.value = recovered && networkFailure &&
      typeof navigator !== 'undefined' && navigator.onLine
  }
  function label(idle = '保存') {
    return status.value === 'saving' ? '保存中' : status.value === 'saved' ? '已保存' :
      status.value === 'failed' ? '保存失败' : idle
  }
  async function retry() {
    if (!active() || busy() || options.canRetry?.() === false ||
      (typeof navigator !== 'undefined' && !navigator.onLine)) return
    retryAvailable.value = false
    await options.retry()
  }
  async function confirmClose() {
    if (busy()) return false
    if (!dirty.value) return true
    const snapshot = options.snapshot(), version = session
    const accepted = await useConfirmationStore().ask({
      title: '放弃未保存的修改？',
      message: '这次修改还没有保存，关闭后会丢失。你可以继续编辑并保存。',
      confirmLabel: '放弃修改', cancelLabel: '继续编辑', tone: 'danger',
    })
    return accepted && !disposed && version === session && !busy() && snapshot === options.snapshot()
  }
  function offline() { if (active()) recovered = true }
  function online() {
    if (active() && recovered && (dirty.value || networkFailure)) retryAvailable.value = true
  }
  function beforeUnload(event: BeforeUnloadEvent) {
    if (!active() || (!dirty.value && !busy())) return
    event.preventDefault()
    event.returnValue = ''
  }
  const unregister = registerUnsavedEditor({ active, dirty: () => dirty.value, busy, snapshot: options.snapshot })
  if (typeof window !== 'undefined') {
    window.addEventListener?.('offline', offline)
    window.addEventListener?.('online', online)
    window.addEventListener?.('beforeunload', beforeUnload)
  }
  onScopeDispose(() => {
    disposed = true
    session++
    unregister()
    if (typeof window !== 'undefined') {
      window.removeEventListener?.('offline', offline)
      window.removeEventListener?.('online', online)
      window.removeEventListener?.('beforeunload', beforeUnload)
    }
  })
  return { dirty, saving, status, retryAvailable, start, succeed, fail, reset, label, retry, confirmClose,
    dismissRetry: () => { retryAvailable.value = false } }
}
export type SaveState = ReturnType<typeof useSaveState>
