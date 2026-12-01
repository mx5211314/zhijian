/** 设备内的手动偏好与系统偏好任一开启时，都停止非必要的动态效果。 */
export function prefersReducedMotion(): boolean {
  return (typeof document !== 'undefined' && document.documentElement?.hasAttribute('data-accessibility-reduced-motion')) ||
    (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true)
}
