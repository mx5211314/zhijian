import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function write(request: APIRequestContext, path: string, data: unknown) {
  const token = await (await request.get('/api/auth/csrf')).json()
  return request.post(path, { headers: { [token.headerName]: token.token }, data })
}
async function login(request: APIRequestContext) {
  await expect(
    await write(request, '/api/auth/login', { username: 'demo', password: 'Between2026!' }),
  ).toBeOK()
}
test('六项真实指标、上传与登录分母、响应式布局和可访问性', async ({ page }) => {
  await login(page.request)
  await write(page.request, '/api/auth/login', {
    username: 'missing_monitoring',
    password: 'Wrong2026!',
  })
  const token = await (await page.request.get('/api/auth/csrf')).json()
  const upload = await page.request.post('/api/media', {
    headers: { [token.headerName]: token.token },
    multipart: {
      file: { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3]) },
    },
  })
  expect(upload.status()).toBe(400)
  await page.goto('/admin/operations')
  const panel = page.locator('.monitoring-panel')
  for (const label of [
    'API 响应时间',
    '图片上传失败率',
    '邮件发送失败率',
    '登录失败率',
    '前端资源加载失败率',
    '数据库连接池',
  ]) {
    await expect(panel.getByRole('heading', { name: label, exact: true })).toBeVisible()
  }
  await expect
    .poll(
      async () => {
        const response = await page.request.get('/api/admin/operations/monitoring')
        return (await response.json()).resources.total
      },
      { timeout: 15000 },
    )
    .toBeGreaterThan(0)
  const current = await (await page.request.get('/api/admin/operations/monitoring')).json()
  expect(current.logins.total).toBeGreaterThanOrEqual(2)
  expect(current.logins.failed).toBeGreaterThanOrEqual(1)
  expect(current.imageUploads.failed).toBeGreaterThanOrEqual(1)
  expect(current.api.total).toBeGreaterThan(0)
  expect(current.pool.available).toBe(true)
  expect(current.pool.max).toBeGreaterThan(0)
  await panel.getByRole('button', { name: '刷新监控' }).click()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect(panel).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )
    const button = await panel.getByRole('button', { name: '刷新监控' }).boundingBox()
    expect(button?.height).toBeGreaterThanOrEqual(44)
  }
  await expect(panel.getByText('暂无样本', { exact: true }).first()).toBeVisible()
  const result = await new AxeBuilder({ page })
    .include('.monitoring-panel')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze()
  expect(result.violations).toEqual([])
})
test('暂时读取失败保留采样，权限失效清空数据并停止轮询', async ({ page }) => {
  await login(page.request)
  await page.goto('/admin/operations')
  const panel = page.locator('.monitoring-panel')
  await expect(panel.getByRole('heading', { name: '数据库连接池' })).toBeVisible()
  await page.route('**/api/admin/operations/monitoring', (route) =>
    route.fulfill({ status: 500, json: { message: '监控临时不可用' } }),
  )
  await panel.getByRole('button', { name: '刷新监控' }).click()
  await expect(panel.getByRole('alert')).toContainText('上次成功采样')
  await expect(panel.getByRole('heading', { name: '数据库连接池' })).toBeVisible()
  await page.unroute('**/api/admin/operations/monitoring')
  let requests = 0
  await page.route('**/api/admin/operations/monitoring', (route) => {
    requests++
    return route.fulfill({ status: 403, json: { message: '权限撤销' } })
  })
  await panel.getByRole('button', { name: '刷新监控' }).click()
  await expect(panel.getByRole('alert')).toContainText('数据已清空')
  await expect(panel.getByRole('heading', { name: '数据库连接池' })).toHaveCount(0)
  await expect(panel.getByRole('button', { name: '刷新监控' })).toBeDisabled()
  await page.clock.install()
  await page.clock.fastForward(20000)
  expect(requests).toBe(1)
})
test('Vue 入口下载失败仍会报告资源，原始 URL 不外传', async ({ page }) => {
  const reports: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/monitoring/resources')) reports.push(request.postData() ?? '')
  })
  await page.route('**/src/main.ts', (route) => route.abort('failed'))
  await page.goto('/login')
  await expect.poll(() => reports.length, { timeout: 15000 }).toBeGreaterThan(0)
  const samples = reports.flatMap((body) => JSON.parse(body).samples)
  expect(samples.some((s) => s.kind === 'SCRIPT' && s.failed > 0)).toBe(true)
  expect(reports.join('')).not.toContain('/src/main.ts')
  expect(reports.join('')).not.toContain('http')
})
test('匿名不能查看站点指标，匿名资源上报必须携带有效 CSRF', async ({ request }) => {
  expect((await request.get('/api/admin/operations/monitoring')).status()).toBe(401)
  const data = { samples: [{ kind: 'SCRIPT', loaded: 2, failed: 1 }] }
  expect((await request.post('/api/monitoring/resources', { data })).status()).toBe(403)
  expect((await write(request, '/api/monitoring/resources', data)).status()).toBe(204)
})
