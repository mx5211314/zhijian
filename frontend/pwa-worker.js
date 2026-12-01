/* 只缓存公开应用外壳。任何 API、照片、外部请求都交给网络。 */
const CACHE = 'between-shell-__VERSION__'
const ASSETS = __PRECACHE__
const OFFLINE = __OFFLINE__
const allowed = new Set([...ASSETS, ...__ASSETS__])
const hashedAsset = path => /^[/]assets[/][A-Za-z0-9_./-]+-[A-Za-z0-9_-]{8,}[.](js|css|woff2?)$/.test(path)
async function prepareOffline() {
  const cache = await caches.open(CACHE)
  for (const path of OFFLINE) {
    if (!(await cache.match(path)))
      await cache.add(new Request(path, { cache: 'reload' }))
  }
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.addAll(ASSETS.map(path => new Request(path, { cache: 'reload' })))
    // 首次安装可以直接使用；升级等待用户保存草稿后确认。
    if (!(await self.registration.active)) await self.skipWaiting()
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
  // 旧缓存保留给尚未刷新的页面，避免跨标签页升级中途丢失离线模块。
})
self.addEventListener('message', event => {
  if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting())
  if (event.data?.type === 'PREPARE_OFFLINE') event.waitUntil((async () => {
    try { await prepareOffline(); event.ports[0]?.postMessage({ type: 'OFFLINE_READY' }) }
    catch { event.ports[0]?.postMessage({ type: 'OFFLINE_FAILED' }) }
  })())
})
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url)
  if (request.method !== 'GET' || request.headers.has('Authorization') || url.origin !== self.location.origin ||
      url.pathname === '/api' || url.pathname.startsWith('/api/')) return
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try { return await fetch(request) }
      catch { return (await (await caches.open(CACHE)).match('/index.html')) || Response.error() }
    })())
    return
  }
  // 新 worker 接管旧标签页时，只回读应用外壳缓存中的旧哈希资源。
  if (!allowed.has(url.pathname) && !hashedAsset(url.pathname)) return
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const cached = await cache.match(url.pathname)
    if (cached) return cached
    if (hashedAsset(url.pathname)) {
      for (const name of await caches.keys()) {
        if (name !== CACHE && name.startsWith('between-shell-')) {
          const previous = await (await caches.open(name)).match(url.pathname)
          if (previous) return previous
        }
      }
    }
    const response = await fetch(request)
    if (allowed.has(url.pathname) && url.search === '' && response.ok &&
        /(?:javascript|text[/]css|font[/])/.test(response.headers.get('Content-Type') || ''))
      await cache.put(url.pathname, response.clone()).catch(() => {})
    return response
  })())
})
