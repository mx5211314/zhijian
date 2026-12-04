import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('等待账号状态期间提前下载页面代码，确认前保留原页面', async ({ page }) => {
  // 本轮只验证点击触发的下载，避免空闲预取先命中模块缓存。
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true })
  })
  const csrf = await (await page.request.get('/api/auth/csrf')).json() as { token: string; headerName: string }
  const password = 'NavigationTest2026!'
  const registered = await page.request.post('/api/auth/register', {
    headers: { [csrf.headerName]: csrf.token },
    data: { username: 'nav_' + randomUUID().slice(0, 8), displayName: '导航验收', password, confirmPassword: password },
  })
  expect(registered).toBeOK()
  await page.goto('/preservation')
  await expect(page.getByRole('heading', { name: '长期保存模式', exact: true })).toBeVisible()

  let release!: () => void
  const statusGate = new Promise<void>(done => { release = done })
  let statusStarted = false
  await page.route('**/api/preservation/status', async route => {
    statusStarted = true
    await statusGate
    await route.continue()
  })
  const moduleRequested = page.waitForRequest(request =>
    new URL(request.url()).pathname === '/src/views/ProfileView.vue',
  )
  try {
    await page.getByRole('link', { name: '我的空间', exact: true }).click({ noWaitAfter: true })
    await expect.poll(() => statusStarted).toBe(true)
    await moduleRequested
    await expect(page).toHaveURL(/\/preservation$/)
    await expect(page.getByRole('heading', { name: '长期保存模式', exact: true })).toBeVisible()
  } finally {
    release()
  }
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.locator('.app-shell')).toBeVisible()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
