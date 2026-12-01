import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { headers: { [csrf.headerName]: csrf.token }, data })
  await expect(response).toBeOK()
  return response.json()
}
async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}
async function makeCircle(request: APIRequestContext) {
  return write(request, '/api/circles', {
    name: '时光手账' + randomUUID().slice(0, 5),
    description: '',
    coverKey: 'forest',
  })
}
async function makeMemory(
  request: APIRequestContext,
  circleId: number,
  title: string,
  occurredOn?: string,
  mediaIds: string[] = [],
) {
  return write(request, '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId,
    title,
    body: '有些风景，和一起去的人，都一直记得。\n这一页写给一起走过的我们。',
    occurredOn,
    timeLabel: occurredOn ? '' : '毕业的那个夏天',
    location: '海边',
    linkUrl: '',
    mediaIds,
  })
}
async function makeAnnouncement(request: APIRequestContext) {
  const draft = await write(request, '/api/admin/announcements', {
    requestKey: randomUUID(),
    content: {
      title: '把小事，慢慢记下来 ' + randomUUID().slice(0, 4),
      summary: '让每一次变化，都成为值得回看的记录。',
      body: '这一回，我们把故事重新整理。\n\n• 时间轴支持按年回看。\n• 每一段故事，都有自己的日期。\n\n历史补录也会保留实际发布时间。',
      kind: 'UPDATE',
      occurredOn: '2026-11-25',
      historical: true,
    },
  })
  return write(request, '/api/admin/announcements/' + draft.id + '/publish', {
    revision: draft.revision,
  })
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5174')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
})

test('公告正文与已读请求解耦，重复打开不同时显示正文和加载提示', async ({ page }, testInfo) => {
  const entry = await makeAnnouncement(page.request)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/announcements/' + entry.id + '/read', async (route) => {
    await gate
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ markedIds: [entry.id] }),
    })
  })
  await page.goto('/notifications?tab=announcements&announcement=' + entry.id)
  const dialog = page.getByRole('dialog', { name: '站点公告', exact: true })
  await expect(dialog.getByRole('heading', { name: entry.title, exact: true })).toBeVisible()
  await expect(dialog.locator('.announcement-loading')).toHaveCount(0)
  await expect(dialog.getByText('正在打开公告…')).toHaveCount(0)
  await expect(dialog.locator('.announcement-reader-body li')).toHaveCount(2)
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
  await dialog.screenshot({ path: testInfo.outputPath('announcement-reader.png') })
  release()
  await expect(dialog.locator('.announcement-reader-read')).toHaveText('已读')
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto('/notifications?tab=announcements&announcement=' + entry.id)
    await expect(dialog.locator('.announcement-reader')).toBeVisible()
    await expect(dialog.locator('.announcement-loading')).toHaveCount(0)
    await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  }
})

test('公告关闭后已读响应仍更新列表，迟到响应不重新打开正文', async ({ page }) => {
  const entry = await makeAnnouncement(page.request)
  let release!: () => void
  let started!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const readStarted = new Promise<void>((resolve) => {
    started = resolve
  })
  await page.route(
    '**/api/announcements/' + entry.id + '/read',
    async (route) => {
      started()
      await gate
      await route.continue()
    },
    { times: 1 },
  )
  await page.goto('/notifications?tab=announcements&announcement=' + entry.id)
  const dialog = page.getByRole('dialog', { name: '站点公告', exact: true })
  await expect(dialog.getByRole('heading', { name: entry.title, exact: true })).toBeVisible()
  await readStarted
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  release()
  await expect(page.locator('.announcement-entry').filter({ hasText: entry.title })).toContainText(
    '已读',
  )
  await expect(dialog).not.toBeVisible()
})

test('公告慢请求可关闭，迟到结果不重新打开；读取失败提供重试', async ({ page }) => {
  const entry = await makeAnnouncement(page.request)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    '**/api/announcements/' + entry.id,
    async (route) => {
      await gate
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(entry),
      })
    },
    { times: 1 },
  )
  await page.goto('/notifications?tab=announcements&announcement=' + entry.id)
  const dialog = page.getByRole('dialog', { name: '站点公告', exact: true })
  await expect(dialog.getByRole('status')).toContainText('正在打开公告')
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  release()
  await expect(dialog).not.toBeVisible()
  await page.route(
    '**/api/announcements/' + entry.id,
    (route) =>
      route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ message: '公告暂不可见' }),
      }),
    { times: 1 },
  )
  await page.goto('/notifications?tab=announcements&announcement=' + entry.id)
  await expect(dialog.getByRole('heading', { name: '这条公告暂时没打开' })).toBeVisible()
  await expect(dialog.locator('.announcement-reader')).toHaveCount(0)
  await dialog.getByRole('button', { name: '重新打开公告', exact: true }).click()
  await expect(dialog.getByRole('heading', { name: entry.title, exact: true })).toBeVisible()
})

test('时间轴年月连续、年份直接定位、详情关闭保留位置，站内选项支持键盘与窄屏', async ({
  page,
}, testInfo) => {
  const circle = await makeCircle(page.request)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const image = await page.request.post('/api/media', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: {
      file: {
        name: 'coast.jpg',
        mimeType: 'image/jpeg',
        buffer: readFileSync(new URL('../public/images/coast.jpg', import.meta.url)),
      },
    },
  })
  await expect(image).toBeOK()
  const photo = await image.json()
  const sea = await makeMemory(page.request, circle.id, '那天，我们一起去看海', '2024-08-06', [
    photo.id,
  ])
  await makeMemory(page.request, circle.id, '夏天还没有结束', '2024-08-01')
  await makeMemory(page.request, circle.id, '春日来信', '2024-03-02')
  await makeMemory(page.request, circle.id, '第一次一起出发', '2019-05-01')
  let releaseCircles!: () => void
  const circlesGate = new Promise<void>((resolve) => {
    releaseCircles = resolve
  })
  await page.route(
    '**/api/circles',
    async (route) => {
      await circlesGate
      await route.continue()
    },
    { times: 1 },
  )
  await page.goto('/memories/timeline')
  await page.getByRole('combobox', { name: '圈子', exact: true }).click()
  releaseCircles()
  await page.getByRole('option', { name: circle.name, exact: true }).click()
  await expect(page.locator('.memory-year-chapter')).toHaveCount(2)
  await expect(page.locator('.memory-month')).toHaveCount(3)
  await expect(page.locator('.memory-story-card')).toHaveCount(4)
  const cover = page.locator('[data-post-id="' + sea.id + '"] .memory-story-photo img')
  await expect(cover).toBeVisible()
  await expect
    .poll(() => cover.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
  expect(
    await page
      .locator('.memory-chronology')
      .evaluate((element) => getComputedStyle(element, '::before').width),
  ).toBe('1px')
  await page.screenshot({
    path: testInfo.outputPath('memory-timeline-desktop.png'),
    fullPage: true,
  })
  await page.getByRole('button', { name: '回看 2019 年', exact: true }).click()
  await expect(page.locator('.memory-story-card')).toHaveCount(1)
  await expect(page.getByRole('combobox', { name: '年份', exact: true })).toHaveText('2019 年')
  await expect(page.getByRole('button', { name: '回看 2024 年', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '第一次一起出发', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await expect(detail).toBeVisible()
  const before = await page.evaluate(() => scrollY)
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(3)
  const year = page.getByRole('combobox', { name: '年份', exact: true })
  await year.focus()
  await year.press('ArrowDown')
  await expect(year).toHaveAttribute('aria-expanded', 'true')
  await year.press('Home')
  await year.press('ArrowDown')
  await year.press('Enter')
  await expect(year).toHaveText('2024 年')
  await expect(page.locator('.memory-story-card')).toHaveCount(3)
  await year.click()
  await expect(page.getByRole('option', { name: '2024 年', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await year.press('Escape')
  await expect(page.getByRole('listbox', { name: '年份' })).toHaveCount(0)
  await year.click()
  await page.getByRole('heading', { name: '沿着年份，慢慢往回看' }).click()
  await expect(year).toHaveAttribute('aria-expanded', 'false')
  await year.click()
  await year.press('Tab')
  await expect(year).toHaveAttribute('aria-expanded', 'false')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('memory-timeline-mobile.png'), fullPage: true })
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('combobox', { name: '圈子', exact: true }).click()
    const menu = page.getByRole('listbox', { name: '圈子', exact: true })
    const bounds = await menu.boundingBox()
    expect(bounds!.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
    expect(
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
    ).toEqual([])
    await page.getByRole('combobox', { name: '圈子', exact: true }).press('Escape')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('combobox', { name: '圈子', exact: true }).click()
  await page.screenshot({ path: testInfo.outputPath('memory-circle-menu-mobile.png') })
})

test('那年今天有独立日期标题，日期待补保留原说明，空态不制造回忆', async ({ page }) => {
  const circle = await makeCircle(page.request)
  const today = (await (await page.request.get('/api/memories')).json()).today as string
  await makeMemory(
    page.request,
    circle.id,
    '去年同一天',
    String(Number(today.slice(0, 4)) - 1) + today.slice(4),
  )
  await makeMemory(page.request, circle.id, '只记得那个夏天')
  await page.goto('/memories/timeline')
  await choose(page, '圈子', circle.name)
  await page.getByRole('button', { name: '那年今天', exact: true }).click()
  await expect(page.locator('.memory-anniversary')).toContainText('同一天，不同的我们')
  await expect(page.locator('.memory-anniversary-stamp strong')).toHaveText(
    today.slice(5).replace('-', '.'),
  )
  await expect(page.getByRole('button', { name: '去年同一天', exact: true })).toBeVisible()
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
  await page.getByRole('button', { name: /^日期待补/ }).click()
  await expect(page.getByRole('combobox', { name: '年份', exact: true })).toHaveCount(0)
  await expect(page.locator('.memory-occurrence')).toHaveText('毕业的那个夏天')
  await expect(page.getByRole('button', { name: '只记得那个夏天', exact: true })).toBeVisible()
  await page.getByLabel('搜索回忆', { exact: true }).fill('一个没有的标题')
  await page.getByRole('button', { name: '搜索这些回忆', exact: true }).click()
  await expect(page.getByRole('heading', { name: '没有找到这段回忆' })).toBeVisible()
  await expect(page.locator('.memory-story-card')).toHaveCount(0)
  await page.getByRole('button', { name: '清除搜索', exact: true }).first().click()
  await expect(page.locator('.memory-story-card')).toHaveCount(1)
})
