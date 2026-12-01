import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { confirmPhotoReview } from './helpers/photo-review'

async function write(request: APIRequestContext, method: 'post' | 'delete' | 'put', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response
}
async function setup(page: Page) {
  const username = 'undo_' + randomUUID().slice(0, 8)
  await write(page.request, 'post', '/api/auth/register', { username, password: 'UndoTest2026!', confirmPassword: 'UndoTest2026!', displayName: '撤销验收' })
  const circle = await (await write(page.request, 'post', '/api/circles', { name: '撤销验收圈子', description: '', coverKey: 'coast' })).json()
  const post = await (await write(page.request, 'post', '/api/posts', {
    kind: 'MEMORY', visibility: 'CIRCLE', circleId: circle.id, title: '撤销验收记录', body: '原始正文始终保留。',
    timeLabel: '', location: '', linkUrl: '', mediaIds: [],
  })).json()
  await page.goto('/memories')
  const card = page.locator('[data-post-id="' + post.id + '"]')
  await expect(card).toBeVisible()
  return { post, circle, card }
}
async function deleteRecord(page: Page, card: ReturnType<Page['locator']>, confirm = true) {
  const menu = card.locator('details.post-more-menu')
  if (!(await menu.evaluate(element => element.hasAttribute('open'))))
    await menu.locator('summary').click()
  await card.getByRole('button', { name: '删除记录', exact: true }).click()
  const dialog = page.getByRole('alertdialog', { name: '删除这条记录？' })
  await dialog.getByRole('button', { name: confirm ? '删除记录' : '取消', exact: true }).click()
}

test('取消删除不写入，删除后撤销恢复原记录，网络失败可以重试', async ({ page }) => {
  const { post, card } = await setup(page)
  let deletes = 0
  page.on('request', request => { if (request.method() === 'DELETE' && request.url().endsWith('/api/posts/' + post.id)) deletes++ })
  await deleteRecord(page, card, false)
  await expect(card).toBeVisible()
  expect(deletes).toBe(0)
  await deleteRecord(page, card)
  await expect(card).toHaveCount(0)
  let fail = true
  await page.route('**/api/record-protection/deletions/*/undo', route => fail
    ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: '撤销网络中断，请重试' }) })
    : route.continue())
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByRole('complementary', { name: '可撤销的操作' }).getByRole('alert')).toContainText('撤销网络中断')
  fail = false
  await page.screenshot({ path: '../runtime/action-undo-e2e/desktop-undo-retry.png', fullPage: true })
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(card).toBeVisible()
  expect(deletes).toBe(1)
  expect((await (await page.request.get('/api/posts/' + post.id)).json()).post.body).toBe('原始正文始终保留。')
})

test('补充删除撤销在详情弹窗内可操作，其他补充继续保留', async ({ page }) => {
  const { post, card } = await setup(page)
  await write(page.request, 'post', '/api/posts/' + post.id + '/contributions', { body: '待恢复的补充正文', mediaIds: [] })
  await write(page.request, 'post', '/api/posts/' + post.id + '/contributions', { body: '继续保留的另一段补充', mediaIds: [] })
  await card.getByRole('button', { name: post.title, exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  const addition = detail.locator('.contribution-item').filter({ hasText: '待恢复的补充正文' })
  await addition.getByRole('button', { name: '删除补充', exact: true }).click()
  await page.getByRole('alertdialog', { name: '删除这段补充？' }).getByRole('button', { name: '删除补充', exact: true }).click()
  await expect(addition).toHaveCount(0)
  await expect(detail.getByText('继续保留的另一段补充', { exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(addition).toBeVisible()
  await expect(detail.locator('.contribution-item')).toHaveCount(2)
})

test('收藏列表消失后仍可撤销并回到原收藏夹，原文件夹删除则回默认收藏', async ({ page }) => {
  const { post } = await setup(page)
  const folder = await (await write(page.request, 'post', '/api/bookmark-folders', { name: '原来的收藏夹' })).json()
  await write(page.request, 'put', '/api/posts/' + post.id + '/bookmark', { active: true })
  await write(page.request, 'put', '/api/posts/' + post.id + '/bookmark-folder', { folderId: folder.id })
  await page.goto('/saved')
  const card = page.locator('[data-post-id="' + post.id + '"]')
  await card.getByRole('button', { name: '已收藏，点击取消收藏', exact: true }).click()
  await expect(card).toHaveCount(0)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(card).toBeVisible()
  expect((await (await page.request.get('/api/posts/' + post.id)).json()).post.bookmarkFolderId).toBe(folder.id)
  await card.getByRole('button', { name: '已收藏，点击取消收藏', exact: true }).click()
  await write(page.request, 'delete', '/api/bookmark-folders/' + folder.id)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(card).toBeVisible()
  expect((await (await page.request.get('/api/posts/' + post.id)).json()).post.bookmarkFolderId ?? null).toBeNull()
})

test('手机上移除最后一张本机照片后可恢复原图说明，并能发布', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { card } = await setup(page)
  await card.getByText('更多', { exact: true }).click()
  await card.getByRole('button', { name: '编辑记录', exact: true }).click()
  const composer = page.getByRole('dialog', { name: '编辑这件小事' })
  const buffer = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 80
    const context = canvas.getContext('2d')!
    context.fillStyle = '#54885a'; context.fillRect(0, 0, 80, 80)
    return Array.from(new Uint8Array(await (await fetch(canvas.toDataURL('image/png'))).arrayBuffer()))
  })
  await composer.locator('input[type="file"]').first().setInputFiles({ name: '本机原图.png', mimeType: 'image/png', buffer: Buffer.from(buffer) })
  const organizer = composer.getByRole('region', { name: '照片顺序与说明' })
  await organizer.getByRole('textbox', { name: '第1张照片说明' }).fill('应该恢复的原始说明')
  await organizer.getByRole('button', { name: '移除照片', exact: true }).click()
  await expect(organizer.locator('[data-organizer-photo]')).toHaveCount(0)
  await page.screenshot({ path: '../runtime/action-undo-e2e/mobile-last-photo-undo.png', fullPage: true })
  await organizer.getByRole('button', { name: '恢复第1张照片', exact: true }).click()
  await expect(organizer.locator('[data-organizer-photo]')).toHaveCount(1)
  await expect(organizer.getByRole('textbox', { name: '第1张照片说明' })).toHaveValue('应该恢复的原始说明')
  await expect.poll(() => organizer.locator('img').evaluate(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await confirmPhotoReview(composer)
  await composer.getByRole('button', { name: '保存修改', exact: true }).click()
  const preflight = composer.getByRole('region', { name: '发布前检查', exact: true })
  await preflight.getByRole('checkbox', { name: /我确认修改后仍为/ }).check()
  await composer.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(composer).not.toBeVisible()
  await expect(card.locator('img').last()).toBeVisible()
})

test('超过十秒撤销入口消失，本人仍可以从回收站恢复', async ({ page }) => {
  const { post, card } = await setup(page)
  await deleteRecord(page, card)
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toHaveCount(0, { timeout: 12000 })
  expect((await page.request.get('/api/posts/' + post.id)).status()).toBe(404)
  await write(page.request, 'post', '/api/record-protection/trash/POST/' + post.id + '/restore')
  expect((await page.request.get('/api/posts/' + post.id)).status()).toBe(200)
})
