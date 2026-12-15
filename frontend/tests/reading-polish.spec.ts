import {
  test,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
  type BrowserContext,
} from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'

let cookies: Awaited<ReturnType<BrowserContext['cookies']>>
let circleId: number, shortId: number, longId: number, untitledId: number, photoId: number
let mediaId: string
const longBody = Array.from(
  { length: 30 },
  (_, index) => `第${index + 1}段，那天我们沿着湖边慢慢走，记住身边的风景和每一个平凡的瞬间。`,
).join('\n')

async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  return response.json()
}
async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
}
async function touch(control: Locator) {
  const box = (await control.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
}
async function selected(control: Locator) {
  await expect(control).toHaveAttribute('aria-pressed', 'true')
  const style = await control.evaluate((node) => {
    const s = getComputedStyle(node)
    const line = getComputedStyle(node, '::after')
    return {
      background: s.backgroundColor,
      shadow: s.boxShadow,
      border: s.borderWidth,
      line: line.width,
    }
  })
  expect(style).toEqual({
    background: 'rgba(0, 0, 0, 0)',
    shadow: 'none',
    border: '0px',
    line: '20px',
  })
}

test.beforeAll(async ({ request, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5217')
  expect((await (await request.get('/api/auth/config')).json()).demo).toBe(true)
  const username = 'reading_' + randomUUID().slice(0, 8),
    password = 'Between2026!'
  await write(request, '/auth/register', {
    username,
    password,
    confirmPassword: password,
    displayName: '阿寻',
    invitation: '',
  })
  const circle = await write(request, '/circles', {
    name: '湖边散步的人',
    description: '一些走过的路，一起慢慢记。',
    coverKey: 'coast',
  })
  circleId = circle.id
  await write(request, '/circles', {
    name: '还没动笔的小地方',
    description: '等第一件小事发生。',
    coverKey: 'forest',
  })
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const uploaded = await request.post('/api/media', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: {
      file: {
        name: 'lake.jpg',
        mimeType: 'image/jpeg',
        buffer: readFileSync(resolve('public/images/coast.jpg')),
      },
    },
  })
  await expect(uploaded).toBeOK()
  mediaId = (await uploaded.json()).id
  async function post(title: string, body: string, extra = {}) {
    return write(request, '/posts', {
      kind: 'NOTE',
      visibility: 'CIRCLE',
      circleId,
      title,
      body,
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
      ...extra,
    })
  }
  shortId = (await post('晚风刚好', '今天沿着熟悉的小路走了一会儿。')).id
  longId = (await post('湖边走过的那些日子', longBody)).id
  untitledId = (await post('', '没有标题的一句话，也有自己的位置。')).id
  photoId = (
    await post('把海边的颜色留住', '一张照片，一段共同回忆。', {
      kind: 'MEMORY',
      mediaIds: [mediaId],
    })
  ).id
  cookies = (await request.storageState()).cookies
})
test.beforeEach(async ({ context }) => {
  await context.addCookies(cookies)
})

for (const width of [320, 390, 430, 1440]) {
  test(`${width}px：个人页、分类、记录点击和圈子卡片`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 })
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await ready(page, '/profile')
    const list = page.getByRole('region', { name: '个人记录列表' })
    await expect(list.locator('[data-post-id]')).toHaveCount(4)
    expect((await list.boundingBox())!.width).toBeLessThanOrEqual(820)
    expect((await list.boundingBox())!.y).toBeLessThan(width < 768 ? 690 : 600)
    const tools = page.locator('.profile-tools-compact')
    expect((await tools.boundingBox())!.y).toBeGreaterThan((await list.boundingBox())!.y)
    const tabs = page.getByRole('group', { name: '个人记录类型' })
    await selected(tabs.getByRole('button', { name: '全部', exact: true }))
    for (const label of ['照片', '共同回忆', '全部']) {
      const tab = tabs.getByRole('button', { name: label, exact: true })
      await touch(tab)
      await tab.click()
      await selected(tab)
      await fits(page)
      await expect(list.locator('[data-post-id]')).toHaveCount(label === '全部' ? 4 : 1)
    }
    if (width === 390 || width === 1440)
      await page.screenshot({ path: info.outputPath('profile.png'), fullPage: false })
    const short = list.locator(`[data-post-id="${shortId}"]`)
    await expect(short.locator('.post-detail-entry')).toHaveCount(0)
    const title = short.getByRole('button', { name: '晚风刚好', exact: true })
    await touch(title)
    await title.focus()
    await page.keyboard.press('Enter')
    const detail = page.getByRole('dialog', { name: '小小日常', exact: true })
    await expect(detail).toContainText('今天沿着熟悉的小路走了一会儿。')
    await detail.getByRole('button', { name: '关闭', exact: true }).click()
    await expect(
      list.locator(`[data-post-id="${longId}"]`).getByRole('button', { name: '阅读全文' }),
    ).toBeVisible()
    await expect(
      list.locator(`[data-post-id="${untitledId}"]`).getByRole('button', { name: '查看详情' }),
    ).toBeVisible()
    await short.getByRole('button', { name: /喜欢这条记录|取消喜欢/ }).click()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    const photo = list.locator(`[data-post-id="${photoId}"] .post-images > button`).first()
    await expect(photo.locator('.responsive-image')).toHaveAttribute('data-image-state', 'ready')
    await photo.click()
    const viewer = page.getByRole('dialog', { name: '照片大图' })
    await expect(viewer).toBeVisible()
    await expect(page.locator('dialog.post-detail-modal[open]')).toHaveCount(0)
    await viewer.getByRole('button', { name: '关闭', exact: true }).click()
    await ready(page, '/')
    const home = page.getByRole('group', { name: '日常记录类型' })
    await home.getByRole('button', { name: '照片', exact: true }).click()
    await selected(home.getByRole('button', { name: '照片', exact: true }))
    await fits(page)
    await ready(page, '/circles')
    await expect(page.locator(`[data-circle-card="${circleId}"]`)).toContainText('今天有更新')
    await expect(page.locator('.circle-grid')).toContainText('还没有记录')
    const cover = page.locator(`[data-circle-card="${circleId}"] .circle-card-cover`)
    expect((await cover.boundingBox())!.height).toBeLessThanOrEqual(150)
    await fits(page)
    if (width === 390)
      await page.screenshot({ path: info.outputPath('circles.png'), fullPage: false })
    await ready(page, '/circles/' + circleId)
    const circleTabs = page.getByRole('group', { name: '圈子主要内容' })
    await circleTabs.getByRole('button', { name: '照片', exact: true }).click()
    await selected(circleTabs.getByRole('button', { name: '照片', exact: true }))
    await circleTabs.getByRole('button', { name: '日常', exact: true }).click()
    await selected(circleTabs.getByRole('button', { name: '日常', exact: true }))
    await fits(page)
    expect(errors).toEqual([])
  })
}

test('相册在加载和失败时保留照片名称，键盘可重试并打开大图', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await ready(page, '/circles/' + circleId)
  let releaseThumb!: () => void
  const thumbGate = new Promise<void>((resolve) => { releaseThumb = resolve })
  const path = '**/api/media/' + mediaId + '*'
  await page.route(path, async (route) => {
    await thumbGate
    await route.fulfill({ status: 503, body: '' })
  })
  await page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true }).click()
  const button = page.getByRole('button', { name: '查看相册第 1 张：阿寻上传，把海边的颜色留住', exact: true })
  await button.focus()
  await expect(button).toHaveAccessibleDescription('照片加载中')
  releaseThumb()
  await expect(button).toHaveAccessibleDescription('照片暂时无法显示，按此重试')
  await expect(button).toBeFocused()
  await page.unroute(path)
  await page.keyboard.press('Enter')
  await expect(button.locator('.responsive-image')).toHaveAttribute('data-image-state', 'ready')
  await expect(button).toHaveAccessibleDescription('')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  let releaseOriginal!: () => void
  const originalGate = new Promise<void>((resolve) => { releaseOriginal = resolve })
  await page.route('**/api/posts/' + photoId, async (route) => {
    await originalGate
    await route.continue()
  })
  await page.keyboard.press('Enter')
  const viewer = page.getByRole('dialog', { name: '照片大图' })
  await expect(viewer.getByRole('status', { name: '正在打开照片' })).toBeVisible()
  await expect(viewer.getByRole('img')).toHaveCount(0)
  releaseOriginal()
  await expect(viewer.getByRole('img', { name: '阿寻上传的照片' })).toBeVisible()
  await expect(viewer.getByRole('status', { name: '正在打开照片' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button).toBeFocused()
})

test('图片失败在原位置重试，成功后恢复大图操作', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  let fail = true,
    attempts = 0
  await page.route('**/api/media/' + mediaId + '*', (route) => {
    attempts++
    return fail ? route.fulfill({ status: 503, body: '' }) : route.continue()
  })
  await ready(page, '/profile')
  const photo = page.locator(`[data-post-id="${photoId}"] .post-images > button`).first()
  await photo.scrollIntoViewIfNeeded()
  const image = photo.locator('.responsive-image')
  await expect(image).toHaveAttribute('data-image-state', 'error')
  const failedBox = (await photo.boundingBox())!
  await expect(photo).toContainText('点击重试')
  expect(await photo.locator('button').count()).toBe(0)
  const before = attempts
  await photo.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => attempts).toBeGreaterThan(before)
  await expect(image).toHaveAttribute('data-image-state', 'error')
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  fail = false
  await photo.click()
  await expect(image).toHaveAttribute('data-image-state', 'ready')
  expect((await photo.boundingBox())!.height).toBeCloseTo(failedBox.height, 0)
  await photo.click()
  await expect(page.getByRole('dialog', { name: '照片大图' })).toBeVisible()
})

test('封面失败不改变高度，头像回退文字，重试恢复封面', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  let fail = true
  await page.route('**/api/auth/me', async (route) => {
    const response = await route.fetch(),
      user = await response.json()
    await route.fulfill({ response, json: { ...user, avatarUrl: '/reading-broken-avatar.jpg' } })
  })
  await page.route('**/reading-broken-avatar.jpg', (route) =>
    route.fulfill({ status: 404, body: '' }),
  )
  // 同时模拟缩略图和原图不可用，避免原图自动回退掩盖重试入口。
  await page.route(/[/]images[/](?:responsive[/])?forest(?:-\d+)?[.]jpg$/, (route) =>
    fail ? route.fulfill({ status: 503, body: '' }) : route.continue(),
  )
  await ready(page, '/profile')
  const cover = page.locator('.personal-profile-cover .responsive-image')
  await expect(cover).toHaveAttribute('data-image-state', 'error')
  const height = (await cover.boundingBox())!.height
  await expect(page.locator('.profile-avatar-button .avatar-text')).toBeVisible()
  fail = false
  const retry = cover.getByRole('button', { name: /^重试，重新加载/ })
  await touch(retry)
  await retry.click()
  await expect(cover).toHaveAttribute('data-image-state', 'ready')
  expect((await cover.boundingBox())!.height).toBe(height)
  await fits(page)
})

test('大字、高对比度和键盘分类仍可阅读操作', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'between:accessibility-preferences:v1',
      JSON.stringify({ largeText: true, highContrast: true, reducedMotion: true }),
    ),
  )
  await page.setViewportSize({ width: 320, height: 1000 })
  await ready(page, '/profile')
  const tabs = page.getByRole('group', { name: '个人记录类型' })
  const photos = tabs.getByRole('button', { name: '照片', exact: true })
  await photos.focus()
  await page.keyboard.press('Enter')
  await selected(photos)
  expect(
    await photos.evaluate((node) => parseFloat(getComputedStyle(node).fontSize)),
  ).toBeGreaterThanOrEqual(18)
  await fits(page)
  const violations = (
    await new AxeBuilder({ page }).include('.profile-page').analyze()
  ).violations.filter((item) => ['critical', 'serious'].includes(item.impact ?? ''))
  expect(violations).toEqual([])
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(photos).toHaveAttribute('aria-pressed', 'true')
  await fits(page)
})

test('圈子封面失败只在封面上重试，圈名及键盘链接仍能进入圈子', async ({ page }) => {
  let fail = true
  // 同时模拟缩略图和原图不可用，避免原图自动回退掩盖重试入口。
  await page.route(/[/]images[/](?:responsive[/])?coast(?:-\d+)?[.]jpg$/, (route) =>
    fail ? route.fulfill({ status: 503, body: '' }) : route.continue(),
  )
  await ready(page, '/circles')
  const card = page.locator(`[data-circle-card="${circleId}"]`)
  const cover = card.locator('.responsive-image')
  await expect(cover).toHaveAttribute('data-image-state', 'error')
  const failedHeight = (await cover.boundingBox())!.height
  await card.getByRole('heading', { name: '湖边散步的人' }).click()
  await expect(page).toHaveURL(new RegExp('/circles/' + circleId + '$'))
  await ready(page, '/circles')
  await expect(cover).toHaveAttribute('data-image-state', 'error')
  await card.locator('a.circle-card').focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp('/circles/' + circleId + '$'))
  await ready(page, '/circles')
  await expect(cover).toHaveAttribute('data-image-state', 'error')
  fail = false
  await cover.click()
  await expect(cover).toHaveAttribute('data-image-state', 'ready')
  await expect(page).toHaveURL(/\/circles$/)
  expect((await cover.boundingBox())!.height).toBe(failedHeight)
})

for (const width of [390, 1440]) {
  test(`${width}px：从首页写作入口完成一次私密发布`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await ready(page, '/')
    await page
      .locator('.quick-composer')
      .getByRole('button', { name: '记一件小事', exact: true })
      .click()
    const composer = page.getByRole('dialog', { name: '记一件小事', exact: true })
    const body = '阅读整理后的发布检查-' + randomUUID()
    await composer.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }).fill(body)
    const publication = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/api\/(posts|drafts\/\d+\/publish)$/.test(new URL(response.url()).pathname),
    )
    await composer.getByRole('button', { name: '发布', exact: true }).click()
    const response = await publication
    expect(response.ok()).toBe(true)
    expect(await response.json()).toMatchObject({ body, visibility: 'SELF' })
    await expect(composer).toBeHidden()
    await ready(page, '/profile')
    await expect(page.getByRole('region', { name: '个人记录列表' })).toContainText(body)
    await fits(page)
  })
}
