// 独立于应用入口：应用模块未下载成功时也能显示重试，而不是永久白屏。
const panel = document.getElementById('startup')
const text = document.getElementById('startup-message')
const retry = document.getElementById('startup-retry')
retry?.addEventListener('click', () => window.location.reload())
const showFailure = () => {
  if (!panel?.isConnected) return
  panel.hidden = false
  if (text) text.textContent = '页面加载较慢或资源下载失败，请检查网络后重新加载。'
  if (retry) retry.hidden = false
}
window.setTimeout(showFailure, 15000)
window.addEventListener(
  'error',
  (event) => {
    if ((event.target instanceof HTMLScriptElement && event.target.type === 'module') || (event.target instanceof HTMLLinkElement && event.target.rel === 'stylesheet')) showFailure()
  },
  true,
)
