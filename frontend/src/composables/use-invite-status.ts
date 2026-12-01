import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { api, errorMessage } from '../lib/api'
import type { Invite } from '../types'

export type InviteState = 'checking' | 'available' | 'used' | 'revoked' | 'expired' | 'error'

export function useInviteStatus(
  invite: Ref<Invite | undefined>,
  circleId: Readonly<Ref<number>>,
  open: Ref<boolean>,
  consumed: () => void,
) {
  const state = ref<InviteState>('checking')
  const usedByName = ref('')
  const error = ref('')
  let generation = 0
  let timer: ReturnType<typeof setInterval> | undefined
  let pending: Promise<void> | undefined

  function stopTimer() {
    clearInterval(timer)
    timer = undefined
  }

  async function refresh() {
    const current = invite.value
    if (!open.value || !current || document.hidden) return
    if (pending) return pending
    const revision = generation
    const id = circleId.value
    pending = (async () => {
      try {
        const rows = await api.invitations(id)
        if (revision !== generation || !open.value || invite.value?.id !== current.id) return
        const row = rows.find((item) => item.id === current.id)
        const previous = state.value
        usedByName.value = row?.usedByName ?? ''
        state.value = !row
          ? 'revoked'
          : row.useCount >= 1
            ? 'used'
            : row.revoked
              ? 'revoked'
              : new Date(row.expiresAt).getTime() <= Date.now()
                ? 'expired'
                : 'available'
        error.value = ''
        if (state.value === 'used' && previous !== 'used') consumed()
        if (['used', 'revoked', 'expired'].includes(state.value)) stopTimer()
      } catch (cause) {
        if (revision !== generation || !open.value) return
        state.value = 'error'
        error.value = '邀请状态暂时无法确认：' + errorMessage(cause)
      } finally {
        if (revision === generation) pending = undefined
      }
    })()
    return pending
  }

  function resume() {
    if (open.value && invite.value && !document.hidden) void refresh()
  }

  watch(
    [open, () => invite.value?.id, circleId],
    () => {
      generation++
      pending = undefined
      stopTimer()
      state.value = 'checking'
      usedByName.value = error.value = ''
      if (!open.value || !invite.value) return
      resume()
      timer = setInterval(resume, 5000)
    },
    { immediate: true },
  )

  document.addEventListener('visibilitychange', resume)
  window.addEventListener('focus', resume)
  onBeforeUnmount(() => {
    generation++
    stopTimer()
    document.removeEventListener('visibilitychange', resume)
    window.removeEventListener('focus', resume)
  })
  return { state, usedByName, error, refresh }
}
