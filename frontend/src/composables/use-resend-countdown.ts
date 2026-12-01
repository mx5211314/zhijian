import { onBeforeUnmount, ref } from 'vue'

export function useResendCountdown() {
  const remaining = ref(0)
  let deadline = 0
  let timer: ReturnType<typeof setInterval> | undefined
  function stop() {
    clearInterval(timer)
    timer = undefined
  }
  function update() {
    remaining.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    if (!remaining.value) stop()
  }
  function start(seconds = 60) {
    stop()
    deadline = Date.now() + Math.max(0, seconds) * 1000
    update()
    if (remaining.value) timer = setInterval(update, 1000)
  }
  onBeforeUnmount(stop)
  return { remaining, start }
}
