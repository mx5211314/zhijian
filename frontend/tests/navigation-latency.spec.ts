import { expect, test, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response.json()
}

test('实际头像和导航点击耗时、首屏内容以及四种宽度', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true })
    // 可控网络测速关闭 worker，避免缓存介入；正常 worker 另由浏览器用例验证。
    Reflect.deleteProperty(Navigator.prototype, 'serviceWorker')
  })
  const password = 'LatencyTest2026!'
  await write(page.request, '/api/auth/register', { username: 'lat_' + randomUUID().slice(0, 8), displayName: '导航测速', password, confirmPassword: password })
  const circle = await write(page.request, '/api/circles', { name: '测速圈子', description: '', coverKey: 'forest' })
  await write(page.request, '/api/posts', { kind: 'NOTE', visibility: 'CIRCLE', circleId: circle.id, title: '测速记录', body: '用于测量首屏内容加载', timeLabel: '', location: '', linkUrl: '', mediaIds: [], requestKey: randomUUID() })
  const delay = Number(process.env.NAV_API_DELAY ?? 500)
  const calls: { path: string; started: number; duration?: number; status?: number }[] = []
  const active = new Map<unknown, typeof calls[number]>()
  page.on('request', request => {
    if (!new URL(request.url()).pathname.startsWith('/api/')) return
    const row = { path: new URL(request.url()).pathname, started: Date.now() }
    calls.push(row); active.set(request, row)
  })
  page.on('response', response => {
    const row = active.get(response.request())
    if (row) { row.duration = Date.now() - row.started; row.status = response.status() }
  })
  await page.route('**/api/**', async route => {
    await new Promise(done => setTimeout(done, delay))
    await route.continue()
  })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(page.locator('.app-shell')).toBeVisible()
  await expect(page.getByText('测速记录', { exact: true }).first()).toBeVisible()
  const sequence = [
    { label: '头像首次', selector: '.topbar-profile-link', path: '/profile', ready: '.profile-home-card' },
    { label: '我的圈子首次', selector: '.sidebar nav a[href="/circles"]', path: '/circles', ready: '[data-circle-card]' },
    { label: '共同回忆首次', selector: '.sidebar nav a[href="/memories"]', path: '/memories', ready: '.stable-record-list' },
    { label: '通知中心首次', selector: '.notification-preview-all', path: '/notifications', ready: '.main-column' },
    { label: '私信首次', selector: '.topbar a[href="/messages"]', path: '/messages', ready: '.main-column' },
    { label: '头像重复', selector: '.topbar-profile-link', path: '/profile', ready: '.profile-home-card' },
    { label: '我的圈子重复', selector: '.sidebar nav a[href="/circles"]', path: '/circles', ready: '[data-circle-card]' },
    { label: '圈子内容', selector: '.sidebar nav a[href="/circles/' + circle.id + '"]', path: '/circles/' + circle.id, ready: '.post-card' },
    { label: '我们的日常重复', selector: '.sidebar nav a[href="/"]', path: '/', ready: '.post-card' },
  ]
  const timings = []
  for (const step of sequence) {
    if (step.path === '/notifications') {
      await page.locator('.notification-trigger').click()
      await page.locator('.notification-preview-shortcuts').getByRole('button', { name: '系统公告', exact: true }).click()
    }
    const before = calls.length
    const contentSelector = step.path === '/profile' ? '[aria-label="个人记录列表"][aria-busy="false"] .post-card'
      : step.path === '/circles' ? '[data-circle-card]'
        : step.path === '/memories' ? '[aria-label="记录列表"][aria-busy="false"]'
          : step.path === '/notifications' ? '.announcement-timeline[aria-busy="false"]'
            : step.path === '/messages' ? '.conversation-list .field-hint:not([aria-busy]), .conversation-row'
              : '.post-card'
    await page.evaluate(({ target, contentSelector }) => {
      const state = { start: 0, navigated: 0, content: 0 }
      Object.assign(window, { __navigationTiming: state })
      document.addEventListener('click', () => {
        state.start = performance.now()
        const observer = new MutationObserver(() => {
          if (location.pathname !== target) return
          state.navigated ||= performance.now()
          if (document.querySelector(contentSelector)) { state.content = performance.now(); observer.disconnect() }
        })
        observer.observe(document.getElementById('app')!, { childList: true, subtree: true, attributes: true })
      }, { once: true, capture: true })
    }, { target: step.path, contentSelector })
    const dataPath = step.path === '/profile' || step.path === '/memories' || step.path === '/' || /^\/circles\/\d+$/.test(step.path)
      ? '/api/posts' : step.path === '/circles' ? '/api/circles/page'
        : step.path === '/messages' ? '/api/messages/conversations' : '/api/announcements'
    const contentResponse = page.waitForResponse(response => new URL(response.url()).pathname === dataPath && response.ok())
    await page.locator(step.selector).first().click({ noWaitAfter: true })
    await expect.poll(() => new URL(page.url()).pathname).toBe(step.path)
    const navigationMs = await page.evaluate(() => {
      const state = (window as unknown as { __navigationTiming: { start: number; navigated: number } }).__navigationTiming
      return Math.round((state.navigated || performance.now()) - state.start)
    })
    await expect(page.locator(step.ready).first()).toBeVisible()
    await contentResponse
    await expect(page.locator(contentSelector).first()).toBeVisible()
    await expect.poll(() => page.evaluate(() => (window as unknown as { __navigationTiming: { content: number } }).__navigationTiming.content)).toBeGreaterThan(0)
    if (step.path === '/profile')
      await expect(page.locator('[aria-label="个人记录列表"]')).toHaveAttribute('aria-busy', 'false')
    const contentMs = await page.evaluate(() => {
      const state = (window as unknown as { __navigationTiming: { start: number; content: number } }).__navigationTiming
      return Math.round(state.content - state.start)
    })
    timings.push({ label: step.label, navigationMs, contentMs, requests: calls.slice(before).map(row => row.path) })
  }
  // 手机使用实际可见的底部“我的”，桌面使用右上角头像。
  const widths = []
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const profile = width < 1000 ? page.locator('.mobile-nav a[href="/profile"]') : page.locator('.topbar-profile-link')
    await profile.click()
    await expect(page).toHaveURL(/\/profile$/)
    await expect(page.locator('.profile-home-card')).toBeVisible()
    await expect(page.locator('[aria-label="个人记录列表"]')).toHaveAttribute('aria-busy', 'false')
    await expect(page.locator('.post-card').filter({ hasText: '测速记录' })).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (process.env.NAV_CAPTURE === '1' && [390, 1440].includes(width))
      await page.screenshot({ path: resolve('../runtime/navigation-final-' + width + '.png'), fullPage: true })
    const home = width < 1000 ? page.locator('.mobile-nav a[href="/"]') : page.locator('.sidebar nav a[href="/"]')
    await home.first().click()
    await expect(page).toHaveURL(new RegExp('/$'))
    widths.push(width)
  }
  expect(errors).toEqual([])
  const output = resolve('../runtime/navigation-latency-' + (process.env.NAV_MEASUREMENT ?? 'current') + '.json')
  await mkdir(resolve('../runtime'), { recursive: true })
  await writeFile(output, JSON.stringify({ simulatedApiLatencyMs: delay, timings, widths, errors, calls }, null, 2))
  console.log(JSON.stringify({ simulatedApiLatencyMs: delay, timings }))
})
