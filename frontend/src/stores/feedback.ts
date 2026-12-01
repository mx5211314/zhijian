import { defineStore } from 'pinia'
import { ref } from 'vue'
import axios from 'axios'
import { describeError } from '../lib/error-feedback'

type Retry = () => unknown | Promise<unknown>
type ErrorDescription = ReturnType<typeof describeError>
export interface FeedbackAction {
  id: number
  owner: string
  label: string
  revision: number
  busy: boolean
}
export interface FeedbackFailure extends ErrorDescription {
  id: number
  surface: string
  actions: FeedbackAction[]
}

export const useFeedbackStore = defineStore('feedback', () => {
  const failures = ref<FeedbackFailure[]>([])
  const callbacks = new Map<number, Retry>()
  let sequence = 0
  let generation = 0
  const surfaceVersions = new Map<string, number>()

  function capture(surface = 'page') {
    const version = generation, surfaceVersion = surfaceVersions.get(surface) ?? 0
    return () => version === generation && surfaceVersion === (surfaceVersions.get(surface) ?? 0)
  }

  function report(cause: unknown, retry: Retry, label = '重试', owner = 'page', surface = 'page') {
    if (axios.isCancel(cause)) return
    const description = describeError(cause)
    let failure = failures.value.find(item => item.key === description.key && item.surface === surface)
    // 同一操作后来返回不同错误时，替换原来那条恢复入口。
    for (const item of [...failures.value]) {
      if (item === failure) continue
      for (const action of [...item.actions])
        if (action.owner === owner && action.label === label) removeAction(item.id, action.id)
    }
    if (!failure) {
      failures.value.push({ ...description, id: ++sequence, surface, actions: [] })
      failure = failures.value[failures.value.length - 1]!
    } else failure.message = description.message
    let action = failure.actions.find(item => item.owner === owner && item.label === label)
    if (!action) {
      failure.actions.push({ id: ++sequence, owner, label, revision: 0, busy: false })
      action = failure.actions[failure.actions.length - 1]!
    }
    action.revision++
    callbacks.set(action.id, retry)
    return failure.id
  }
  function removeAction(id: number, actionId: number) {
    const failure = failures.value.find(item => item.id === id)
    if (!failure) return
    callbacks.delete(actionId)
    failure.actions = failure.actions.filter(action => action.id !== actionId)
    if (!failure.actions.length) failures.value = failures.value.filter(item => item.id !== id)
  }
  function dismiss(id: number) {
    const failure = failures.value.find(item => item.id === id)
    failure?.actions.forEach(action => callbacks.delete(action.id))
    failures.value = failures.value.filter(item => item.id !== id)
  }
  function clearOwner(owner: string) {
    for (const failure of [...failures.value])
      for (const action of [...failure.actions])
        if (action.owner === owner) removeAction(failure.id, action.id)
  }
  function resolve(owner: string, label: string) {
    for (const failure of [...failures.value])
      for (const action of [...failure.actions])
        if (action.owner === owner && action.label === label) removeAction(failure.id, action.id)
  }
  function clearSurface(surface: string) {
    surfaceVersions.set(surface, (surfaceVersions.get(surface) ?? 0) + 1)
    for (const failure of [...failures.value]) if (failure.surface === surface) dismiss(failure.id)
  }
  async function retry(id: number, actionId: number) {
    const failure = failures.value.find(item => item.id === id)
    const action = failure?.actions.find(item => item.id === actionId)
    const callback = callbacks.get(actionId)
    if (!failure || !action || !callback || action.busy) return
    action.busy = true
    const revision = action.revision
    try {
      const result = await callback()
      // false 表示用户取消确认，或当前状态不允许操作，保留恢复入口。
      if (result !== false && action.revision === revision) removeAction(id, actionId)
    } catch (cause) {
      // 退出或关闭弹窗后，迟到的失败不能恢复旧反馈或回调。
      if (callbacks.has(actionId)) report(cause, callback, action.label, action.owner, failure.surface)
    } finally { action.busy = false }
  }
  function reset() {
    generation++
    surfaceVersions.clear()
    failures.value = []
    callbacks.clear()
  }
  return { failures, capture, report, dismiss, clearOwner, clearSurface, resolve, retry, reset }
})
