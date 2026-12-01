import { getCurrentInstance, onScopeDispose } from 'vue'
import { getActivePinia } from 'pinia'
import { useFeedbackStore } from '../stores/feedback'

/** 只保存当前组件的手动恢复入口，卸载后不再引用旧账号或旧记录。 */
export function useOperationFeedback() {
  const pinia = getActivePinia()
  const feedback = useFeedbackStore(pinia)
  const owner = 'component:' + getCurrentInstance()!.uid
  let active = true
  onScopeDispose(() => { active = false; feedback.clearOwner(owner) })
  const capture = (targetSurface?: string) => {
    const dialogs = typeof document === 'undefined' ? [] :
      document.querySelectorAll?.<HTMLDialogElement>('dialog[open][data-feedback-surface]') ?? []
    const surface = targetSurface ?? dialogs[dialogs.length - 1]?.dataset.feedbackSurface ?? 'page'
    const current = feedback.capture(surface)
    return (cause: unknown, retry: () => unknown | Promise<unknown>, label = '重试') => {
      if (!active || !current()) return
      return feedback.report(cause, retry, label, owner, surface)
    }
  }
  const report = (cause: unknown, retry: () => unknown | Promise<unknown>, label = '重试') =>
    capture()(cause, retry, label)
  report.capture = capture
  report.clear = (label: string) => feedback.resolve(owner, label)
  return report
}
