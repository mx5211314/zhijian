/** Clipboard API 仅在安全上下文可用；域名内测目前为 HTTP，需提供用户手势下的旧式复制回退。 */
export async function copyText(text: string): Promise<boolean> {
  if (!text || !text.trim()) return false
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 浏览器可能报告 Clipboard API 存在，但因权限、焦点或 insecure context 拒绝。
  }
  if (typeof document === 'undefined' || !document.body || !document.execCommand) return false
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  field.tabIndex = -1
  field.setAttribute('aria-hidden', 'true')
  field.style.position = 'fixed'
  field.style.left = '0'
  field.style.top = '0'
  field.style.width = '1px'
  field.style.height = '1px'
  field.style.padding = '0'
  field.style.border = '0'
  field.style.opacity = '0.01'
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
  // showModal() 会使 dialog 外的节点 inert；临时文本框必须位于当前弹窗内。
  const container =
    previous?.closest('dialog[open]') ?? document.querySelector('dialog[open]') ?? document.body
  container.appendChild(field)
  try {
    field.focus({ preventScroll: true })
    field.select()
    field.setSelectionRange(0, field.value.length)
    return document.execCommand('copy') === true
  } catch {
    return false
  } finally {
    field.remove()
    if (previous?.isConnected) previous.focus({ preventScroll: true })
  }
}
