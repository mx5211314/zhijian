import { selectOption } from './helpers/select-option'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function write(request: APIRequestContext, path: string, data: unknown, method = 'POST') {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.fetch(path, {
    method,
    headers: { [csrf.headerName]: csrf.token },
    data,
  })
  expect(response.ok(), await response.text()).toBe(true)
  return response.headers()['content-type']?.includes('json') ? response.json() : undefined
}
test.beforeEach(async ({ page }) => {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
})

test('编排参与人、PDF 与打印页下载、原尺寸图片包、二维码直达与四种宽度', async ({ page }, info) => {
  const circle = await write(page.request, '/api/circles', {
    name: '实体册验收 ' + Date.now(),
    description: '',
    coverKey: 'forest',
  })
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4l8AAAAASUVORK5CYII=',
    'base64',
  )
  const uploaded = await page.request.post('/api/media', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: { file: { name: 'sample.png', mimeType: 'image/png', buffer: image } },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const photo = await uploaded.json()
  for (const [index, title] of ['海边散步', '山间晚餐'].entries()) {
    await write(page.request, '/api/posts', {
      kind: 'MEMORY',
      visibility: 'CIRCLE',
      circleId: circle.id,
      title,
      body: '把这一刻保存下来，留给未来慢慢翻看。',
      occurredOn: '2026-08-06',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: index === 0 ? [photo.id] : [],
    })
  }
  await page.goto('/memory-books')
  await page.getByRole('button', { name: '新建回忆册', exact: true }).click()
  await selectOption(page.getByRole('combobox', { name: '回忆册类型', exact: true }), 'TOPIC')
  await selectOption(page
    .getByRole('combobox', { name: '来源圈子', exact: true }), String(circle.id))
  await page.getByLabel('标题（可选）', { exact: true }).fill('有风的日子 · 一起走过')
  await page.getByRole('button', { name: '创建仅自己可见的草稿' }).click()
  await expect(page.getByLabel('回忆册标题', { exact: true })).toHaveValue('有风的日子 · 一起走过')
  await selectOption(page.getByRole('combobox', { name: /封面配色/ }), 'OCEAN')
  await selectOption(page.getByRole('combobox', { name: /封面照片/ }), photo.id)
  await page.getByLabel('扉页文字', { exact: true }).fill('给一起走过这些日子的我们。')
  await page.getByLabel('填写参与人', { exact: true }).fill('小满')
  await page.getByRole('button', { name: '加入署名', exact: true }).click()
  const panel = page.getByRole('region', { name: '记忆册与实体输出' })
  await expect(panel.getByRole('button', { name: '核对输出内容', exact: true })).toBeDisabled()
  await page.getByRole('checkbox', { name: '我已核对文字、照片和顺序，确认保存当前内容' }).check()
  await page.getByRole('button', { name: '确认并分享给圈友', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: '有风的日子 · 一起走过', exact: true }),
  ).toBeVisible()
  await panel.getByRole('checkbox', { name: '在回忆册或图片包内附上分享二维码' }).check()
  await panel.getByRole('button', { name: '核对输出内容', exact: true }).click()
  await expect(panel.getByRole('status')).toContainText('2 段记录 · 1 张照片')
  await expect(panel.getByRole('button', { name: '下载PDF 回忆册', exact: true })).toBeDisabled()
  await panel
    .getByRole('checkbox', { name: '我已核对本册内容与参与人的输出授权，确认下载' })
    .check()
  const pdfEvent = page.waitForEvent('download')
  await panel.getByRole('button', { name: '下载PDF 回忆册', exact: true }).click()
  const pdf = await pdfEvent
  expect(await pdf.failure()).toBeNull()
  const pdfPath = info.outputPath('downloaded-book.pdf')
  await pdf.saveAs(pdfPath)
  expect((await readFile(pdfPath)).subarray(0, 4).toString()).toBe('%PDF')
  await panel.getByRole('button', { name: /打印照片页.*A4/ }).click()
  await expect(
    panel.getByRole('checkbox', { name: '我已核对本册内容与参与人的输出授权，确认下载' }),
  ).toHaveCount(0)
  await selectOption(panel.getByRole('combobox', { name: '每页照片数', exact: true }), '1')
  await panel.getByRole('button', { name: '核对输出内容', exact: true }).click()
  await expect(panel.locator('.memory-output-summary')).toContainText('1 页 A4')
  await expect(panel.locator('.memory-output-warning')).toContainText('150 DPI')
  await panel
    .getByRole('checkbox', { name: '我已核对本册内容与参与人的输出授权，确认下载' })
    .check()
  const printEvent = page.waitForEvent('download')
  await panel.getByRole('button', { name: '下载打印照片页', exact: true }).click()
  const print = await printEvent
  expect(await print.failure()).toBeNull()
  await print.saveAs(info.outputPath('downloaded-print.pdf'))
  await panel.getByRole('button', { name: /高清图片包.*ZIP/ }).click()
  await panel.getByRole('button', { name: '核对输出内容', exact: true }).click()
  await expect(panel.locator('.memory-output-summary')).toContainText('1 张照片')
  await panel
    .getByRole('checkbox', { name: '我已核对本册内容与参与人的输出授权，确认下载' })
    .check()
  const zipEvent = page.waitForEvent('download')
  await panel.getByRole('button', { name: '下载高清图片包', exact: true }).click()
  const zip = await zipEvent
  expect(await zip.failure()).toBeNull()
  const zipPath = info.outputPath('downloaded-photos.zip')
  await zip.saveAs(zipPath)
  expect((await readFile(zipPath)).subarray(0, 2).toString()).toBe('PK')
  await panel.getByRole('button', { name: '生成分享二维码', exact: true }).click()
  await expect(panel.getByRole('img', { name: '这本回忆册的分享二维码' })).toBeVisible()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 950 })
    await panel.scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(
      await panel
        .getByRole('button', { name: '生成分享二维码', exact: true })
        .evaluate((el) => el.getBoundingClientRect().height),
    ).toBeGreaterThanOrEqual(40)
  }
  await page.setViewportSize({ width: 390, height: 950 })
  await panel.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('output-mobile.png') })
  const link = await panel
    .getByRole('link', { name: '打开这本回忆册的分享页' })
    .getAttribute('href')
  expect(link).toMatch(/\/memory-books[?]book=\d+$/)
  await page.goto(link!)
  await expect(page.getByLabel('回忆册标题', { exact: true })).toHaveValue('有风的日子 · 一起走过')
})

test('扫码页未登录先登录、圈外账号无内容、圈友可直接阅读', async ({
  page,
  browser,
  playwright,
}) => {
  const circle = await write(page.request, '/api/circles', {
    name: '扫码权限验收 ' + Date.now(),
    description: '',
    coverKey: 'forest',
  })
  await write(page.request, '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '扫码可见的真实回忆',
    body: '圈内阅读的正文',
    occurredOn: '2026-08-06',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  let book = await write(page.request, '/api/memory-books', {
    kind: 'TOPIC',
    title: '圈内二维码记忆册',
    circleId: circle.id,
    generate: true,
  })
  book = await write(page.request, `/api/memory-books/${book.book.id}/confirm`, {
    revision: book.book.revision,
    confirmed: true,
    share: true,
  })
  const baseURL = String(test.info().project.use.baseURL),
    path = `/memory-books?book=${book.book.id}`
  const anonymous = await browser.newContext({ baseURL })
  const friend = await playwright.request.newContext({ baseURL })
  try {
    const anonymousPage = await anonymous.newPage()
    await anonymousPage.goto(path)
    await expect(anonymousPage).toHaveURL(/\/login[?]redirect=/)
    await write(friend, '/api/auth/login', { username: 'xiaolin', password: 'Between2026!' })
    expect((await friend.get(`/api/memory-books/${book.book.id}`)).status()).toBeGreaterThanOrEqual(
      400,
    )
    const invite = await write(page.request, `/api/circles/${circle.id}/invites`, {})
    await write(friend, `/api/invitations/${invite.token}/accept`, { message: '一起回看' })
    const requests = await (
      await page.request.get(`/api/circles/${circle.id}/join-requests?status=PENDING`)
    ).json()
    await write(
      page.request,
      `/api/circles/${circle.id}/join-requests/${requests.items[0].id}/decision`,
      { decision: 'APPROVE', note: '圈内扫码阅读' },
    )
    const friendContext = await browser.newContext({
      baseURL,
      storageState: await friend.storageState(),
    })
    try {
      const friendPage = await friendContext.newPage()
      await friendPage.goto(path)
      await expect(friendPage.getByRole('heading', { name: '扫码可见的真实回忆' })).toBeVisible()
      await expect(friendPage.getByRole('region', { name: '记忆册与实体输出' })).toHaveCount(0)
      const edit = {
        revision: book.book.revision,
        title: book.book.title,
        description: '',
        coverMediaId: null,
        entries: book.entries.map(
          (e: { id: number; title: string; body: string; chapter: string }) => ({
            ...e,
            mediaIds: [],
          }),
        ),
      }
      await write(page.request, `/api/memory-books/${book.book.id}`, edit, 'PUT')
      await friendPage.reload()
      await expect(friendPage.getByRole('heading', { name: '扫码可见的真实回忆' })).toHaveCount(0)
      await expect(friendPage.locator('.memory-workspace').getByRole('alert')).toBeVisible()
    } finally {
      await friendContext.close()
    }
  } finally {
    await anonymous.close()
    await friend.dispose()
  }
})
