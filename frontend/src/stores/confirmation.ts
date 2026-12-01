import { defineStore } from 'pinia'
import { nextTick, onScopeDispose, shallowRef } from 'vue'

export type ConfirmationOptions = {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'default' | 'danger'
}

export type ConfirmationRequest = Required<ConfirmationOptions> & { id: number }

export const useConfirmationStore = defineStore('confirmation', () => {
  const request = shallowRef<ConfirmationRequest>()
  let serial = 0
  let resolvePending: ((accepted: boolean) => void) | undefined

  function ask(options: ConfirmationOptions): Promise<boolean> {
    // 重复操作直接取消，不排队执行用户没有逐一确认的写入。
    if (request.value) return Promise.resolve(false)
    return new Promise((resolve) => {
      resolvePending = resolve
      request.value = {
        id: ++serial,
        confirmLabel: '继续',
        cancelLabel: '取消',
        tone: 'default',
        ...options,
      }
    })
  }

  function answer(accepted: boolean) {
    const resolve = resolvePending
    resolvePending = undefined
    request.value = undefined
    // 先关闭最上层弹窗、归还焦点，再继续原操作。
    void nextTick(() => resolve?.(accepted))
  }

  function cancel() {
    answer(false)
  }

  onScopeDispose(cancel)
  return { request, ask, answer, cancel }
})
