import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test.use({ serviceWorkers: 'allow' })

test('正式构建启用真实 Service Worker 后头像与圈子导航正常', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const password = 'NavigationRuntime2026!'
  const response = await page.request.post('/api/auth/register', {
    headers: { [csrf.headerName]: csrf.token },
    data: { username: 'nrt_' + randomUUID().slice(0, 8), displayName: '正式构建验收', password, confirmPassword: password },
  })
  expect(response).toBeOK()
  await page.goto('/')
  await expect(page.locator('.app-shell')).toBeVisible()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const profile = width < 1000 ? '.mobile-nav a[href="/profile"]' : '.topbar-profile-link'
    await page.locator(profile).click()
    await expect(page).toHaveURL(/\/profile$/)
    await expect(page.locator('[aria-label="个人记录列表"]')).toHaveAttribute('aria-busy', 'false')
    await expect(page.getByText('你还没留下第一件小事', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const circles = width < 1000 ? '.mobile-nav a[href="/circles"]' : '.sidebar nav a[href="/circles"]'
    await page.locator(circles).click()
    await expect(page).toHaveURL(/\/circles$/)
  }
  await expect(page.getByText('离线启动资源尚未准备完成，请联网后重新打开一次。', { exact: true })).toHaveCount(0)
  expect(errors).toEqual([])
})
