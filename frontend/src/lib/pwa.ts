import { ref, shallowRef } from 'vue'
import { flushLocalEditors } from './local-drafts'
interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
export const installPrompt = shallowRef<InstallPrompt>()
export const updateReady = ref(false)
export const offlineReady = ref(false)
export const pwaError = ref('')
let registration: ServiceWorkerRegistration | undefined
let refreshing = false
export function initializePwa() {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installPrompt.value = event as InstallPrompt
  })
  window.addEventListener('appinstalled', () => {
    installPrompt.value = undefined
  })
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return
  const monitor = (value: ServiceWorkerRegistration) => {
    registration = value
    updateReady.value = !!value.waiting && !!navigator.serviceWorker.controller
    value.addEventListener('updatefound', () => {
      value.installing?.addEventListener('statechange', () => {
        updateReady.value = !!value.waiting && !!navigator.serviceWorker.controller
      })
    })
  }
  void navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then(monitor)
    .catch(() => {
      pwaError.value = '离线启动资源尚未准备完成，请联网后重新打开一次。'
    })
  window.addEventListener('online', () => {
    void registration?.update().catch(() => {})
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine)
      void registration?.update().catch(() => {})
  })
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) window.location.reload()
  })
}
export async function prepareOfflineWriting() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return
  const ready = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<undefined>(resolve => window.setTimeout(resolve, 15000)),
  ])
  const worker = ready?.active
  if (!worker) throw new Error('OFFLINE_WORKER_UNAVAILABLE')
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel()
    const timer = window.setTimeout(() => {
      channel.port1.close(); reject(new Error('OFFLINE_PREPARATION_TIMEOUT'))
    }, 60000)
    channel.port1.onmessage = event => {
      window.clearTimeout(timer)
      channel.port1.close()
      if (event.data?.type === 'OFFLINE_READY') { offlineReady.value = true; resolve() }
      else reject(new Error('OFFLINE_PREPARATION_FAILED'))
    }
    worker.postMessage({ type: 'PREPARE_OFFLINE' }, [channel.port2])
  })
}
export async function refreshApplication() {
  await flushLocalEditors()
  if (!registration?.waiting) return
  refreshing = true
  registration.waiting.postMessage({ type: 'ACTIVATE_UPDATE' })
}
