import { test, expect, type APIRequestContext, type BrowserContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const password = 'DeviceSafe2026!'
async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function register(context: BrowserContext) {
  const username = 'device_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  expect(
    (
      await write(context.request, 'post', '/api/auth/register', {
        username,
        password,
        confirmPassword: password,
        displayName: '登录设备测试',
      })
    ).status(),
  ).toBe(200)
  return username
}
async function login(context: BrowserContext, username: string, nextPassword = password) {
  expect(
    (
      await write(context.request, 'post', '/api/auth/login', { username, password: nextPassword })
    ).status(),
  ).toBe(200)
}

test('多设备逐台退出、一键退出其他设备、近期安全记录和未读提醒', async ({
  page,
  browser,
  baseURL,
}) => {
  const username = await register(page.context())
  const mobile = await browser.newContext({
    baseURL,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1 Safari/604.1',
  })
  const tablet = await browser.newContext({
    baseURL,
    userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
  })
  try {
    await login(mobile, username)
    await page.goto('/security')
    const devices = page.getByRole('region', { name: /^登录设备/ })
    await expect(devices.getByRole('listitem')).toHaveCount(2)
    await expect(devices.getByText('当前设备', { exact: true })).toBeVisible()
    await expect(devices.getByText('iPhone · Safari', { exact: true })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: '账号安全提醒' })).toBeVisible()
    await expect(devices.getByText(/最近活动：/).first()).toBeVisible()
    await devices.getByRole('button', { name: '退出iPhone · Safari', exact: true }).click()
    await page
      .getByRole('alertdialog', { name: '退出这台设备？' })
      .getByRole('button', { name: '确认退出', exact: true })
      .click()
    await expect(devices.getByRole('listitem')).toHaveCount(1)
    expect((await mobile.request.get('/api/auth/me')).status()).toBe(401)
    expect((await page.request.get('/api/auth/me')).status()).toBe(200)
    await login(mobile, username)
    await login(tablet, username)
    await devices.getByRole('button', { name: '刷新登录设备', exact: true }).click()
    await expect(devices.getByRole('listitem')).toHaveCount(3)
    await devices.getByRole('button', { name: /一键退出其他设备/ }).click()
    await page
      .getByRole('alertdialog', { name: '退出其他设备？' })
      .getByRole('button', { name: '退出其他设备', exact: true })
      .click()
    await expect(devices.getByRole('listitem')).toHaveCount(1)
    await expect(devices.getByRole('status')).toContainText('当前设备保持登录')
    expect((await mobile.request.get('/api/auth/me')).status()).toBe(401)
    expect((await tablet.request.get('/api/auth/me')).status()).toBe(401)
    expect((await page.request.get('/api/auth/me')).status()).toBe(200)
    const records = page.getByRole('region', { name: '近期安全操作记录', exact: true })
    await expect(
      records.getByRole('heading', { name: '其他设备已退出', exact: true }),
    ).toBeVisible()
    await expect(records.getByRole('heading', { name: /新设备登录$/ }).first()).toBeVisible()
    await records.getByRole('button', { name: '标为已读', exact: true }).click()
    await expect(records.getByRole('status')).toContainText('标为已读')
    await expect(page.getByRole('status').filter({ hasText: '账号安全提醒' })).toHaveCount(0)
    await page.reload()
    await expect(devices.getByRole('listitem')).toHaveCount(1)
  } finally {
    await mobile.close()
    await tablet.close()
  }
})

test('手机安全页无横向溢出、权限受保护、退出当前设备回到登录页', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await register(page.context())
  await page.goto('/security')
  const devices = page.getByRole('region', { name: /^登录设备/ })
  await expect(devices.getByRole('listitem')).toHaveCount(1)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true)
  const audit = await new AxeBuilder({ page })
    .include('[aria-labelledby="login-devices-heading"]')
    .include('#security-events')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(audit.violations).toEqual([])
  await devices.getByRole('button', { name: '退出当前设备', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '退出当前设备？' })
    .getByRole('button', { name: '确认退出', exact: true })
    .click()
  await expect(page).toHaveURL(/\/login[?]signedOut=1$/)
  expect((await page.request.get('/api/auth/devices')).status()).toBe(401)
  expect((await page.request.get('/api/auth/security/events')).status()).toBe(401)
})

test('密码修改后出现安全提醒，其他设备退出，记录不显示密码', async ({ page, browser, baseURL }) => {
  const username = await register(page.context())
  const other = await browser.newContext({ baseURL })
  const changed = 'UpdatedDevice2026!'
  try {
    await login(other, username)
    await page.goto('/security')
    const settings = page.getByRole('region', { name: '登录账号 · ' + username, exact: true })
    await settings.getByLabel('当前密码', { exact: true }).fill(password)
    await settings.getByLabel('新密码', { exact: true }).fill(changed)
    await settings.getByLabel('确认新密码', { exact: true }).fill(changed)
    await settings.getByRole('button', { name: '更新密码并重新登录', exact: true }).click()
    await expect(page).toHaveURL(/\/login[?]changed=1$/)
    expect((await other.request.get('/api/auth/me')).status()).toBe(401)
    await page.getByLabel('账号', { exact: true }).fill(username)
    await page.getByLabel('密码', { exact: true }).fill(changed)
    await page.getByRole('button', { name: '走进我们的空间', exact: true }).click()
    await expect(page).toHaveURL(new RegExp('/$'))
    await page.getByRole('link', { name: '查看安全记录', exact: true }).click()
    const records = page.getByRole('region', { name: '近期安全操作记录', exact: true })
    await expect(records.getByRole('heading', { name: /登录密码已修改$/ })).toBeVisible()
    await expect(records).not.toContainText(password)
    await expect(records).not.toContainText(changed)
    const rows = await (await page.request.get('/api/auth/devices')).json()
    expect(rows).toHaveLength(1)
  } finally {
    await other.close()
  }
})

test('慢请求途中标为已读和退出设备后，提醒与记录仍显示最新结果', async ({
  page,
  browser,
  baseURL,
}) => {
  const username = await register(page.context())
  const mobile = await browser.newContext({
    baseURL,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1 Safari/604.1',
  })
  let releaseSummary!: () => void
  let releaseRecords!: () => void
  const summaryGate = new Promise<void>((resolve) => {
    releaseSummary = resolve
  })
  const recordsGate = new Promise<void>((resolve) => {
    releaseRecords = resolve
  })
  let summaryCaptured!: () => void
  let recordsCaptured!: () => void
  const summaryReady = new Promise<void>((resolve) => {
    summaryCaptured = resolve
  })
  const recordsReady = new Promise<void>((resolve) => {
    recordsCaptured = resolve
  })
  try {
    await login(mobile, username)
    // 保存一份标记已读前的响应，直到写入完成后才交给页面。
    await page.route(
      '**/api/auth/security/summary',
      async (route) => {
        const response = await route.fetch()
        summaryCaptured()
        await summaryGate
        await route.fulfill({ response })
      },
      { times: 1 },
    )
    await page.goto('/security')
    await summaryReady
    const records = page.getByRole('region', { name: '近期安全操作记录', exact: true })
    await expect(records.getByRole('heading', { name: /新设备登录$/ }).first()).toBeVisible()
    await records.getByRole('button', { name: '标为已读', exact: true }).click()
    await expect(records.getByRole('status')).toContainText('标为已读')
    const refreshedSummary = page.waitForResponse(
      async (response) =>
        response.url().endsWith('/api/auth/security/summary') &&
        response.status() === 200 &&
        (await response.json()).unreadCount === 0,
    )
    releaseSummary()
    await refreshedSummary
    await expect(page.getByRole('status').filter({ hasText: '账号安全提醒' })).toHaveCount(0)

    await page.route(
      '**/api/auth/security/events',
      async (route) => {
        const response = await route.fetch()
        recordsCaptured()
        await recordsGate
        await route.fulfill({ response })
      },
      { times: 1 },
    )
    await records.getByRole('button', { name: '刷新安全操作记录', exact: true }).click()
    await recordsReady
    const devices = page.getByRole('region', { name: /^登录设备/ })
    await devices.getByRole('button', { name: '退出iPhone · Safari', exact: true }).click()
    await page
      .getByRole('alertdialog', { name: '退出这台设备？' })
      .getByRole('button', { name: '确认退出', exact: true })
      .click()
    await expect(devices.getByRole('status')).toContainText('该设备已退出')
    releaseRecords()
    await expect(
      records.getByRole('heading', { name: '登录设备已退出', exact: true }),
    ).toBeVisible()
    expect((await mobile.request.get('/api/auth/me')).status()).toBe(401)
  } finally {
    releaseSummary()
    releaseRecords()
    await mobile.close()
  }
})

test('重新显示页面后刷新其他设备的登录和安全记录', async ({ page, browser, baseURL }) => {
  const username = await register(page.context())
  await page.goto('/security')
  const devices = page.getByRole('region', { name: /^登录设备/ })
  const records = page.getByRole('region', { name: '近期安全操作记录', exact: true })
  await expect(devices.getByRole('listitem')).toHaveCount(1)
  await expect(records.getByRole('heading', { name: /新设备登录$/ })).toHaveCount(1)
  const mobile = await browser.newContext({
    baseURL,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1 Safari/604.1',
  })
  try {
    await login(mobile, username)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(devices.getByRole('listitem')).toHaveCount(2)
    await expect(records.getByRole('heading', { name: /新设备登录$/ })).toHaveCount(2)
  } finally {
    await mobile.close()
  }
})
