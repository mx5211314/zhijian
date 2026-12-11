import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { headers: { [csrf.headerName]: csrf.token }, data })
  await expect(response).toBeOK()
  return response.json()
}
async function chooseFilter(page: Page, label: string, choice: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name: choice, exact: true }).click()
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(['http://127.0.0.1:5174', 'http://127.0.0.1:5217']).toContain(baseURL)
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
})

test('注册标题不把尾字拆开，个人页账号安全入口明显且手机可点击', async ({ page }, testInfo) => {
  await page.goto('/register')
  const title = page.getByRole('heading', { name: '先拥有一个自己的空间。', exact: true })
  await expect(title).toBeVisible()
  for (const width of [505, 390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    const phrase = title.locator('.register-title-phrase')
    expect(await phrase.evaluate((element) => element.getClientRects().length)).toBe(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page.getByRole('button', { name: '我有朋友的邀请', exact: true })).toBeVisible()
  }
  await page.setViewportSize({ width: 505, height: 840 })
  await page
    .locator('.login-panel')
    .screenshot({ path: testInfo.outputPath('register-layout-fixed.png') })
  await page.goto('/profile')
  await page.locator('.profile-tools-compact > summary').click()
  const security = page.locator('.profile-security-entry')
  await expect(security).toContainText('账号安全')
  await expect(security).toContainText('邮箱找回')
  expect(
    await security.evaluate((element) => element.getBoundingClientRect().height),
  ).toBeGreaterThanOrEqual(44)
  await page
    .getByRole('navigation', { name: '个人工具与账号', exact: true })
    .screenshot({ path: testInfo.outputPath('profile-shortcuts.png') })
  await page
    .locator('.profile-security-entry')
    .screenshot({ path: testInfo.outputPath('profile-security-visible.png') })
  await page.setViewportSize({ width: 320, height: 700 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await security.click()
  await expect(page.getByRole('heading', { name: '账号安全', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: '找回邮箱', exact: true })).toBeVisible()
})

test('按事件日期回看、年份筛选、日期待补和那年今天，窄屏与可访问性', async ({ page }, testInfo) => {
  const circle = await write(page.request, '/api/circles', {
    name: '时间回看测试',
    description: '',
    coverKey: 'forest',
  })
  const make = (title: string, occurredOn?: string) =>
    write(page.request, '/api/posts', {
      kind: 'MEMORY',
      visibility: 'CIRCLE',
      circleId: circle.id,
      title,
      body: '一起记得的故事。',
      occurredOn,
      timeLabel: occurredOn ? '' : '毕业那个夏天',
      location: '',
      linkUrl: '',
      mediaIds: [],
    })
  const newer = await make('后来一起看的海', '2024-08-06')
  const older = await make('今天才补录的旧事', '2019-05-01')
  const undated = await make('只有模糊时间的回忆')
  const day = (await (await page.request.get('/api/memories')).json()).today as string
  const previous = String(Number(day.slice(0, 4)) - 1) + day.slice(4)
  await make('去年这个日子', previous)
  await page.goto('/memories')
  await page.getByRole('link', { name: /按时间回看/ }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/memories/timeline')
  await chooseFilter(page, '圈子', circle.name)
  await expect(page.locator('[data-post-id="' + newer.id + '"]')).toBeVisible()
  const order = await page
    .locator('[data-post-id]')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('data-post-id')))
  expect(order.indexOf(String(newer.id))).toBeLessThan(order.indexOf(String(older.id)))
  expect(order).not.toContain(String(undated.id))
  await chooseFilter(page, '年份', '2024 年')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await page.getByRole('button', { name: '后来一起看的海', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await expect(detail).toBeVisible()
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByRole('button', { name: /日期待补/ }).click()
  await expect(page.getByRole('button', { name: '只有模糊时间的回忆', exact: true })).toBeVisible()
  await expect(page.locator('.memory-occurrence')).toContainText('毕业那个夏天')
  await page.getByRole('button', { name: '那年今天', exact: true }).click()
  await expect(page.getByRole('button', { name: '去年这个日子', exact: true })).toBeVisible()
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await page.getByRole('button', { name: '时间轴', exact: true }).click()
  await page.getByLabel('搜索回忆', { exact: true }).fill('没有这个关键词')
  await page.getByRole('button', { name: '搜索这些回忆', exact: true }).click()
  await expect(page.getByRole('heading', { name: '没有找到这段回忆' })).toBeVisible()
  await page.getByRole('button', { name: '清除搜索', exact: true }).first().click()
  await expect(page.getByRole('button', { name: '后来一起看的海', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('timeline-mobile.png') })
  await page.setViewportSize({ width: 320, height: 640 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  for (const button of await page
    .getByRole('group', { name: '回忆视图' })
    .getByRole('button')
    .all()) {
    expect(await button.evaluate((element) => getComputedStyle(element).whiteSpace)).toBe('nowrap')
    expect(await button.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    )
  }
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(audit.violations).toEqual([])
})

test('时间轴翻页失败保留旧结果，重试同一游标不重复', async ({ page }) => {
  const circle = await write(page.request, '/api/circles', {
    name: '时间轴分页',
    description: '',
    coverKey: 'forest',
  })
  for (let index = 0; index < 14; index++)
    await write(page.request, '/api/posts', {
      kind: 'MEMORY',
      visibility: 'CIRCLE',
      circleId: circle.id,
      title: '分页回忆 ' + index,
      body: '回忆不能漏页。',
      occurredOn: '2020-01-01',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    })
  await page.goto('/memories/timeline')
  await chooseFilter(page, '圈子', circle.name)
  await expect(page.locator('[data-post-id]')).toHaveCount(12)
  await page.route(
    '**/api/memories?*cursor=*',
    (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: '下一页暂时没打开' }),
      }),
    { times: 3 },
  )
  await page.getByRole('button', { name: '继续回看更早的故事', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('下一页暂时没打开')
  await expect(page.locator('[data-post-id]')).toHaveCount(12)
  await page.getByRole('button', { name: '重试继续回看', exact: true }).click()
  await expect(page.locator('[data-post-id]')).toHaveCount(14)
  const ids = await page
    .locator('[data-post-id]')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('data-post-id')))
  expect(new Set(ids).size).toBe(14)
})
