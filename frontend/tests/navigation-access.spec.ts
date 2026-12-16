import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function account(page: Page) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const password = 'NavigationAccess2026!'
  const registered = await page.request.post('/api/auth/register', {
    headers: { [csrf.headerName]: csrf.token },
    data: { username: 'nac_' + randomUUID().slice(0, 8), displayName: '切换权限验收', password, confirmPassword: password },
  })
  expect(registered).toBeOK()
  await page.goto('/')
  await expect(page.locator('.app-shell')).toBeVisible()
  return password
}
async function pause(request: APIRequestContext, password: string) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const result = await request.post('/api/preservation/pause', {
    headers: { [csrf.headerName]: csrf.token }, data: { currentPassword: password, confirmed: true },
  })
  expect(result).toBeOK()
}
async function openProfile(page: Page) {
  await page.locator('.gallery-account-menu > summary').click()
  await page.locator('.gallery-account-panel').getByRole('link', { name: '我的空间', exact: true }).click()
}

test('点击头像的内容请求收到账号受限时隐藏外壳，恢复后能再次导航', async ({ page }) => {
  await account(page)
  await page.route('**/api/posts?*', route => route.fulfill({
    status: 423, contentType: 'application/json', body: JSON.stringify({ code: 'ACCOUNT_PAUSED', message: '账号已停用' }),
  }))
  await openProfile(page)
  await expect(page).toHaveURL(/\/preservation$/)
  await expect(page.locator('.app-shell')).toHaveCount(0)
  // 受限响应模拟跨标签事件；设置接口仍由真实后端返回 ACTIVE，确认不会锁死恢复路径。
  await page.unroute('**/api/posts?*')
  await expect(page.getByRole('link', { name: '我的空间', exact: true })).toBeVisible()
  await page.getByRole('link', { name: '我的空间', exact: true }).click()
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.locator('.profile-home-card')).toBeVisible()
})

test('其他会话停用账号后内部点击会清除会话，不能继续读圈子', async ({ page }) => {
  const password = await account(page)
  await pause(page.request, password)
  await page.locator('.gallery-primary a[href="/circles"]').click()
  await expect(page).toHaveURL(/\/login\?/)
  await expect(page.locator('.app-shell')).toHaveCount(0)
  await expect(page.locator('.profile-home-card, [data-circle-card]')).toHaveCount(0)
})

test('普通圈子权限拒绝只显示内容错误，不误判账号停用', async ({ page }) => {
  await account(page)
  await page.route('**/api/posts?*', route => route.fulfill({
    status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'FORBIDDEN', message: '没有圈子权限' }),
  }))
  await openProfile(page)
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByRole('alert').filter({ hasText: '没有圈子权限' })).toBeVisible()
  await expect(page.locator('.app-shell')).toBeVisible()
})

test('快速连续点账号菜单与横向导航不等待已离开的页面请求', async ({ page }) => {
  await account(page)
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  await page.route('**/api/profile/summary', async route => { await gate; await route.continue() })
  try {
    await openProfile(page)
    await expect(page).toHaveURL(/\/profile$/)
    await page.locator('.gallery-primary a[href="/circles"]').click()
    await expect(page).toHaveURL(/\/circles$/)
    await page.locator('.notification-trigger').click()
    await page.locator('.notification-preview-all').click()
    await expect(page).toHaveURL(/\/notifications(?:\?|$)/)
    await page.locator('.gallery-primary a[href="/"]').click()
    await expect(page).toHaveURL(new RegExp('/$'))
  } finally { finish() }
})
