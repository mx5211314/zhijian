import { notificationBackground } from './notification-navigation'
import { prefersReducedMotion } from './reduced-motion'

/** 按字数和换行限制预览，避免长段落或连续短行占满详情。 */
export function detailTextPreview(text: string, maxCharacters = 420, maxLines = 8) {
  const lines = text.split('\n')
  const characters = Array.from(lines.slice(0, maxLines).join('\n'))
  const truncated = lines.length > maxLines || characters.length > maxCharacters
  return { text: truncated ? characters.slice(0, maxCharacters).join('').trimEnd() + '…' : text, truncated }
}

/** 仅锁定详情下方的页面；嵌套图片弹窗继续使用各自的滚动容器。 */
export function lockDetailBackground() {
  const body = document.body
  const root = document.documentElement
  const position = { left: window.scrollX, top: window.scrollY }
  const location = window.location.href
  const properties = ['position', 'top', 'left', 'right', 'width', 'overflow', 'padding-right']
  const previous = properties.map(name => [name, body.style.getPropertyValue(name), body.style.getPropertyPriority(name)])
  const rootOverflow = [root.style.getPropertyValue('overflow'), root.style.getPropertyPriority('overflow')]
  const scrollbar = Math.max(0, window.innerWidth - root.clientWidth)
  const padding = parseFloat(window.getComputedStyle(body).paddingRight) || 0
  body.style.position = 'fixed'
  body.style.top = -position.top + 'px'
  body.style.left = -position.left + 'px'
  body.style.right = '0'
  body.style.width = '100%'
  body.style.overflow = 'hidden'
  if (scrollbar) body.style.paddingRight = padding + scrollbar + 'px'
  root.style.overflow = 'hidden'
  let released = false
  return () => {
    if (released) return
    released = true
    for (const [name, value, priority] of previous) body.style.setProperty(name!, value!, priority)
    root.style.setProperty('overflow', rootOverflow[0]!, rootOverflow[1])
    if (notificationBackground(window.location.href) === notificationBackground(location))
      window.scrollTo({ ...position, behavior: 'instant' })
  }
}

/** 只滚动详情容器，避免 scrollIntoView 连带移动背景列表。 */
export function revealDetailElement(container: HTMLElement | undefined, element: HTMLElement | undefined) {
  if (!container || !element) return
  const available = container.clientHeight
  const elementRect = element.getBoundingClientRect()
  const offset = elementRect.top - container.getBoundingClientRect().top
  const padding = Math.max(16, (available - elementRect.height) / 2)
  container.scrollTo({
    top: Math.max(0, container.scrollTop + offset - padding),
    behavior: prefersReducedMotion() ? 'instant' : 'smooth',
  })
  element.focus({ preventScroll: true })
}
