import type { ConfirmationOptions } from '../stores/confirmation'

type Editor = {
  active: () => boolean
  dirty: () => boolean
  busy: () => boolean
  snapshot: () => string
}
const editors = new Set<Editor>()

export function registerUnsavedEditor(editor: Editor) {
  editors.add(editor)
  return () => editors.delete(editor)
}

export async function allowEditorNavigation(
  ask: (options: ConfirmationOptions) => Promise<boolean>,
): Promise<boolean> {
  const active = [...editors].filter((editor) => editor.active())
  if (active.some((editor) => editor.busy())) return false
  const pending = active.filter((editor) => editor.dirty())
  if (!pending.length) return true
  const snapshots = pending.map((editor) => editor.snapshot())
  if (!(await ask({
    title: '离开前还有未保存的内容',
    message: '当前修改还没有保存，离开可能丢失这些内容。要继续离开吗？',
    confirmLabel: '离开页面',
    cancelLabel: '继续编辑',
    tone: 'danger',
  }))) return false
  // 确认期间如果又编辑、开始保存或打开了另一份表单，不放行旧的确认。
  return ![...editors].some((editor) => editor.active() && (editor.busy() || (editor.dirty() &&
    (!pending.includes(editor) || editor.snapshot() !== snapshots[pending.indexOf(editor)]))))
}
