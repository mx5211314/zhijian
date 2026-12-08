import { selectOption } from './helpers/select-option'
import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function write(page: Page, path: string, data: unknown) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const response = await page.request.post('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  return response.json()
}
async function editor(page: Page) {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
  await page.locator('.quick-composer').getByRole('button', { name: '记一件小事', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '记一件小事', exact: true })
  await expect(modal.getByRole('textbox', { name: '今天有什么想留住的？' })).toBeEnabled()
  return modal
}
function input(title: string, visibility = 'SELF', circleId?: number) {
  return {
    kind: 'NOTE',
    visibility,
    circleId,
    title,
    body: '继续保留的草稿正文',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
    revision: 0,
  }
}
test.beforeEach(async ({ page }) => {
  const config = await (await page.request.get('/api/auth/config')).json()
  expect(config.demo).toBe(true)
  await write(page, '/auth/login', { username: config.username, password: config.password })
})

test('冷启动圈子列表迟到不阻塞无标题私密发布', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/circles/page*', async (route) => {
    await gate
    await route.continue()
  })
  try {
    const modal = await editor(page)
    const body = '圈子尚未载入-' + randomUUID()
    await modal.getByRole('textbox', { name: '今天有什么想留住的？' }).fill(body)
    await expect(modal.locator('.composer-options')).not.toHaveAttribute('open')
    await modal.getByRole('button', { name: '发布', exact: true }).click()
    await expect(modal).not.toBeVisible()
    const posts = await (
      await page.request.get('/api/posts?scope=mine&search=' + encodeURIComponent(body))
    ).json()
    expect(posts.items.find((post: { body: string }) => post.body === body)).toMatchObject({
      title: '',
      visibility: 'SELF',
    })
  } finally {
    release()
  }
})

test('无标题一次发布不受其他草稿查询失败影响，也不改动其他草稿', async ({ page }) => {
  const other = await write(page, '/drafts', input('其他草稿-' + randomUUID().slice(0, 8)))
  const modal = await editor(page)
  await page.route('**/api/drafts', async (route) => {
    if (route.request().method() === 'GET')
      await route.fulfill({ status: 503, json: { message: '其他草稿列表不可用' } })
    else await route.continue()
  })
  const body = '没有标题也能直接发布-' + randomUUID()
  await modal.getByRole('textbox', { name: '今天有什么想留住的？' }).fill(body)
  await modal.getByRole('button', { name: '发布', exact: true }).click()
  await expect(modal).not.toBeVisible()
  const untouched = await (await page.request.get('/api/drafts/' + other.id)).json()
  expect(untouched).toMatchObject({
    title: other.title,
    body: other.body,
    revision: other.revision,
  })
  const posts = await (
    await page.request.get('/api/posts?scope=mine&search=' + encodeURIComponent(body))
  ).json()
  expect(posts.items.filter((post: { body: string }) => post.body === body)).toHaveLength(1)
})

test('共同回忆仍校验标题与正文，补全后同次点击即可发布', async ({ page }) => {
  await editor(page)
  const modal = page.locator('.composer-modal')
  await modal.locator('.composer-options summary').click()
  await modal.getByRole('button', { name: '邀请圈友一起写', exact: true }).click()
  await modal.getByRole('button', { name: '发布', exact: true }).click()
  const review = modal.getByRole('region', { name: '发布前检查', exact: true })
  await expect(review).toContainText('共同记录需要标题')
  await expect(review).toContainText('正文还没有填写')
  await modal.getByLabel('给这件事起个名字').fill('共同回忆校验-' + randomUUID().slice(0, 8))
  await modal.getByLabel('从你的视角开始，朋友可以接着补充').fill('补齐正文后继续。')
  await modal.getByRole('button', { name: '发布', exact: true }).click()
  await expect(modal).not.toBeVisible()
})

test('私密草稿扩大到圈内必须确认，改回私密可重新检查并直接发布', async ({ page }) => {
  const circles = await (await page.request.get('/api/circles')).json()
  const circle = circles.find((item: { status: string }) => item.status === 'ACTIVE')
  expect(circle).toBeTruthy()
  const draft = await write(page, '/drafts', input('范围检查-' + randomUUID().slice(0, 8)))
  await page.goto('/drafts')
  await page
    .locator('[data-draft-id="' + draft.id + '"]')
    .getByRole('button', { name: '继续写', exact: true })
    .click()
  const modal = page.getByRole('dialog', { name: '继续写草稿', exact: true })
  await selectOption(modal.getByLabel('发到哪里'), String(circle.id))
  await modal.getByRole('button', { name: '发布', exact: true }).click()
  const review = modal.getByRole('region', { name: '发布前检查', exact: true })
  await expect(review).toContainText(circle.name)
  await expect(review.getByRole('checkbox')).toBeVisible()
  await expect(modal.getByRole('button', { name: '确认发布', exact: true })).toBeDisabled()
  await review.getByRole('button', { name: '改为仅自己可见', exact: true }).click()
  await modal.getByRole('button', { name: '发布', exact: true }).click()
  await expect(modal).not.toBeVisible()
  const posts = await (
    await page.request.get('/api/posts?scope=mine&search=' + encodeURIComponent(draft.title))
  ).json()
  expect(posts.items.find((post: { title: string }) => post.title === draft.title).visibility).toBe(
    'SELF',
  )
})

test('超大原图仍拒绝，身份检查失败可重试且不会发布', async ({ page }) => {
  const modal = await editor(page)
  await modal
    .getByLabel('从相册选择照片', { exact: true })
    .setInputFiles({
      name: '超大照片.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(32 * 1024 * 1024 + 1),
    })
  await expect(modal.getByRole('alert').filter({ hasText: '超大照片.png' })).toContainText('32 MB')
  await expect(modal.locator('[data-organizer-photo]')).toHaveCount(0)
  await modal
    .getByRole('textbox', { name: '今天有什么想留住的？' })
    .fill('检查失败后重试-' + randomUUID())
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 503, json: { message: '身份服务暂不可用' } }),
  )
  await modal.getByRole('button', { name: '发布', exact: true }).click()
  const review = modal.getByRole('region', { name: '发布前检查', exact: true })
  await expect(review).toContainText('发布前检查未完成')
  await expect(modal).toBeVisible()
  await page.unroute('**/api/auth/me')
  await modal.getByRole('button', { name: '发布', exact: true }).click()
  await expect(modal).not.toBeVisible()
})

test('草稿列表仍先打开最新草稿，原范围圈内发布无需二次确认', async ({ page }) => {
  const circles = await (await page.request.get('/api/circles')).json()
  const circle = circles.find((item: { status: string }) => item.status === 'ACTIVE')
  const draft = await write(
    page,
    '/drafts',
    input('原范围草稿-' + randomUUID().slice(0, 8), 'CIRCLE', circle.id),
  )
  await page.goto('/drafts')
  await page
    .locator('[data-draft-id="' + draft.id + '"]')
    .getByRole('button', { name: '发布', exact: true })
    .click()
  const modal = page.getByRole('dialog', { name: '继续写草稿', exact: true })
  await expect(modal.getByLabel('今天有什么想留住的？')).toHaveValue(draft.body)
  await modal.getByRole('button', { name: '发布', exact: true }).click()
  await expect(modal).not.toBeVisible()
})
