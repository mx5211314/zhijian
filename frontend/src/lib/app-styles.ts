/** 样式未下载时不挂载业务页面，避免 SVG 原始尺寸和私密页面闪现。 */
export async function waitForAppStyles(timeoutMs = 8000): Promise<void> {
  const started = Date.now()
  while (
    getComputedStyle(document.documentElement).getPropertyValue('--between-style-ready').trim() !==
    '1'
  ) {
    if (Date.now() - started >= timeoutMs) throw new Error('APP_STYLES_UNAVAILABLE')
    await new Promise<void>((resolve) => window.setTimeout(resolve, 80))
  }
}
