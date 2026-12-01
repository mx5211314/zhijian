import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'

async function write(
  request: APIRequestContext,
  method: 'post' | 'put',
  path: string,
  data?: unknown,
) {
  const token = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [token.headerName]: token.token }, data })
}
async function login(request: APIRequestContext) {
  expect((await (await request.get('/api/auth/config')).json()).demo).toBe(true)
  await expect(
    await write(request, 'post', '/api/auth/login', { username: 'demo', password: 'Between2026!' }),
  ).toBeOK()
}
async function enable(request: APIRequestContext, enabled: boolean, mode = 'READ_ONLY') {
  const state = (await (await request.get('/api/admin/operations')).json()).maintenance
  await expect(
    await write(request, 'put', '/api/admin/operations/maintenance', {
      ...state,
      enabled,
      mode,
      message: '站点维护验收，请稍后再试。',
      retentionDays: 30,
    }),
  ).toBeOK()
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5260')
  await login(page.request)
})
test.afterEach(async ({ page }) => {
  await expect
    .poll(async () => (await (await page.request.get('/api/admin/operations')).json()).busy, {
      timeout: 60000,
    })
    .toBe(false)
  await enable(page.request, false)
})
test('后台入口、容量统计、维护提示与手机布局', async ({ page }) => {
  await page.goto('/admin')
  await page.getByRole('link', { name: /站长运维面板/ }).click()
  await expect(page.getByRole('heading', { name: '站长运维面板' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '私有文件用量' })).toBeVisible()
  await expect(page.getByRole('button', { name: '创建完整备份' })).toBeDisabled()
  await page.getByLabel('启用维护模式').check()
  await page.getByLabel('给访问者的维护提示').fill('正在整理站点数据，预计稍后恢复。')
  await page.getByRole('button', { name: '保存维护设置' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确认保存' }).click()
  await expect(page.getByLabel('网站维护提示')).toContainText('正在整理站点数据')
  await expect(page.getByRole('button', { name: '创建完整备份' })).toBeEnabled()
  for (const width of [1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    const layout = await page.evaluate(() => ({
      width: innerWidth,
      scroll: document.documentElement.scrollWidth,
      overflowing: [...document.querySelectorAll('body *')]
        .filter((element) => {
          const rect = element.getBoundingClientRect()
          return rect.width > 0 && rect.right > innerWidth + 1
        })
        .slice(0, 12)
        .map((element) => ({
          tag: element.tagName,
          class: element.className,
          right: element.getBoundingClientRect().right,
        })),
    }))
    expect(layout.scroll, JSON.stringify(layout)).toBeLessThanOrEqual(width)
    await expect(page.getByRole('button', { name: '保存维护设置' })).toBeVisible()
  }
  await page.screenshot({
    path: '../runtime/operations-validation-20261126/operations-mobile.png',
    fullPage: true,
  })
  const result = await new AxeBuilder({ page })
    .include('.operations-page')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze()
  expect(result.violations).toEqual([])
})
test('创建备份、重新校验、真实隔离恢复与操作追踪', async ({ page }) => {
  await enable(page.request, true)
  await page.goto('/admin/operations')
  await page.getByRole('button', { name: '创建完整备份' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '创建完整备份' }).click()
  await expect(page.locator('.operations-list > li').first()).toContainText('校验通过', {
    timeout: 60000,
  })
  const row = page.locator('.operations-list > li').first()
  await row.getByRole('button', { name: '重新校验' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '开始校验' }).click()
  await expect(row.getByRole('button', { name: '恢复到隔离环境' })).toBeEnabled({ timeout: 60000 })
  await row.getByRole('button', { name: '恢复到隔离环境' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '开始隔离演练' }).click()
  await expect(page.locator('.operations-list > li').first()).toContainText(
    '逐表数据摘要、外键与全部文件校验通过',
    { timeout: 60000 },
  )
  await page.getByRole('button', { name: '操作追踪', exact: true }).click()
  await expect(page.locator('.operations-list')).toContainText('发起隔离恢复演练')
  await expect(page.locator('.operations-list')).toContainText('创建完整备份')
  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.screenshot({
    path: '../runtime/operations-validation-20261126/operations-desktop.png',
    fullPage: true,
  })
})
test('普通用户无法查看运维数据，维护限制写入且支持只停上传', async ({ page, browser }) => {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5260' })
  try {
    const registered = await write(context.request, 'post', '/api/auth/register', {
      username: 'ops_' + randomUUID().replaceAll('-', '').slice(0, 12),
      password: 'Operations2026!',
      confirmPassword: 'Operations2026!',
      displayName: '运维权限测试',
    })
    await expect(registered).toBeOK()
    expect((await context.request.get('/api/admin/operations')).status()).toBe(403)
    expect(
      (
        await write(context.request, 'post', '/api/admin/operations/backups', { confirmed: true })
      ).status(),
    ).toBe(403)
    await enable(page.request, true)
    expect((await context.request.get('/api/circles')).status()).toBe(200)
    expect(
      (
        await write(context.request, 'post', '/api/circles', {
          name: '应被维护阻止',
          description: '',
          coverKey: 'forest',
        })
      ).status(),
    ).toBe(503)
    await enable(page.request, true, 'UNAVAILABLE')
    expect((await context.request.get('/api/circles')).status()).toBe(503)
    expect((await context.request.get('/api/operations/status')).status()).toBe(200)
    await enable(page.request, true, 'PAUSE_UPLOADS')
    expect((await context.request.get('/api/circles')).status()).toBe(200)
    const token = await (await context.request.get('/api/auth/csrf')).json()
    const upload = await context.request.post('/api/media', {
      headers: { [token.headerName]: token.token },
      multipart: {
        file: { name: 'test.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3]) },
      },
    })
    expect(upload.status()).toBe(503)
  } finally {
    await context.close()
  }
})
test('加载失败可重试；权限撤销清空先前管理数据', async ({ page }) => {
  let unavailable = true
  await page.route('**/api/admin/operations', (route) =>
    unavailable
      ? route.fulfill({ status: 500, json: { message: '临时无法读取站点状态' } })
      : route.continue(),
  )
  await page.goto('/admin/operations')
  await expect(page.getByRole('button', { name: '重新加载', exact: true })).toBeVisible()
  unavailable = false
  await page.getByRole('button', { name: '重新加载', exact: true }).click()
  await expect(page.getByRole('heading', { name: '私有文件用量' })).toBeVisible()
  await page.unroute('**/api/admin/operations')
  await page.route('**/api/admin/operations', (route) =>
    route.fulfill({ status: 403, json: { message: '管理权限已撤销' } }),
  )
  await page.getByRole('button', { name: '刷新数据' }).click()
  await expect(page.getByRole('alert')).toContainText('管理数据已清空')
  await expect(page.getByRole('heading', { name: '私有文件用量' })).toHaveCount(0)
  await page.unroute('**/api/admin/operations')
})
