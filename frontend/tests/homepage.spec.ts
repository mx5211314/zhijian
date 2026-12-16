import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'

async function write(request: APIRequestContext, method: 'post' | 'put' | 'delete', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
}
async function create(request: APIRequestContext, path: string, data: unknown) {
  const result = await write(request, 'post', path, data)
  await expect(result).toBeOK()
  return result.json()
}
async function account(request: APIRequestContext) {
  const username = 'home_' + randomUUID().slice(0, 8), password = 'HomepageTest2026!'
  await create(request, '/api/auth/register', { username, password, confirmPassword: password, displayName: '回看测试' })
  return { username, password }
}
async function circle(request: APIRequestContext, name: string) {
  return create(request, '/api/circles', { name, description: '', coverKey: 'coast' })
}
async function story(request: APIRequestContext, circleId: number, title: string, kind = 'NOTE', mediaIds: string[] = []) {
  return create(request, '/api/posts', { kind, visibility: 'CIRCLE', circleId, title, body: '记得那天的风，和身边熟悉的人。', timeLabel: '', location: '', linkUrl: '', mediaIds })
}
async function panel(page: Page) {
  const details = page.locator('details.homepage-preferences')
  await expect(details).toBeVisible()
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click()
  const region = page.getByRole('region', { name: '个性化首页' })
  await expect(region.getByLabel('阅读密度')).toBeEnabled()
  return region
}
async function saved(page: Page, change: () => Promise<unknown>) {
  const response = page.waitForResponse(result => result.url().endsWith('/api/homepage/preferences') && result.request().method() === 'PUT' && result.ok())
  await change(); await response
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
}

test('常用圈子优先、范围和类型保存、刷新恢复、切回全部确实清空', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await account(page.request)
  const first = await circle(page.request, '海边小事'), second = await circle(page.request, '山间回看')
  await story(page.request, first.id, '海边日常')
  await story(page.request, second.id, '山间共同回忆', 'MEMORY')
  await story(page.request, second.id, '山间日常')
  await page.goto('/')
  let preferences = await panel(page)
  const before = await page.locator('.home-gallery-circles > a').allTextContents()
  const target = before[0]?.includes(first.name) ? second : first
  await saved(page, () => preferences.getByRole('button', { name: target.name, exact: true }).click())
  await expect(page.locator('.home-gallery-circles > a').first()).toContainText(target.name)
  await saved(page, () => selectOption(preferences.getByLabel('查看范围'), String(second.id)))
  await saved(page, () => selectOption(preferences.getByLabel('首页内容'), 'MEMORY'))
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await expect(page.locator('[data-post-id]')).toContainText('山间共同回忆')
  await page.reload(); preferences = await panel(page)
  await expect(preferences.getByLabel('查看范围')).toContainText(second.name)
  await expect(preferences.getByLabel('首页内容')).toContainText('共同回忆')
  await expect(preferences.getByRole('button', { name: target.name, exact: true })).toHaveAttribute('aria-pressed', 'true')
  await saved(page, () => selectOption(preferences.getByLabel('查看范围'), ''))
  await saved(page, () => selectOption(preferences.getByLabel('首页内容'), 'ALL'))
  await page.reload(); preferences = await panel(page)
  await expect(preferences.getByLabel('查看范围')).toContainText('全部有权限的圈子')
  await expect(page.locator('[data-post-id]')).toHaveCount(3)
  const stored = await (await page.request.get('/api/homepage/preferences')).json()
  expect(stored.circleId).toBeNull(); expect(stored.kind).toBe('ALL')
  const violations = (await new AxeBuilder({ page }).include('.home-personalization').analyze()).violations.filter(item => ['critical', 'serious'].includes(item.impact ?? ''))
  expect(violations).toEqual([]); expect(errors).toEqual([])
  await preferences.screenshot({ path: '../runtime/homepage-validation-20261126/desktop-panel.png' })
})

test('最近浏览只在详情成功后写入一次，重复打开去重，删除后移除摘要', async ({ page }) => {
  await account(page.request)
  const group = await circle(page.request, '旧故事')
  const record = await story(page.request, group.id, '风吹过的那个下午')
  let writes = 0
  page.on('request', request => { if (request.method() === 'PUT' && request.url().endsWith('/api/homepage/recent/' + record.id)) writes++ })
  await page.goto('/')
  const card = page.locator('[data-post-id="' + record.id + '"]')
  await card.getByRole('button', { name: record.title, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '小小日常', exact: true })
  await expect(dialog).toContainText(record.title)
  await expect.poll(() => writes).toBe(1)
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  const preferences = await panel(page)
  await expect(preferences.locator('.home-recent-link')).toHaveCount(1)
  await preferences.locator('.home-recent-link').click()
  await expect(dialog).toContainText(record.title)
  await expect.poll(() => writes).toBe(2)
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  expect(await (await page.request.get('/api/homepage/recent')).json()).toHaveLength(1)
  await card.locator('summary[aria-label="记录更多操作"]').click()
  await card.getByRole('button', { name: '删除记录', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', { name: '删除这条记录？', exact: true })
  await confirmation.getByRole('button', { name: '删除记录', exact: true }).click()
  await expect(confirmation).not.toBeVisible()
  await expect(preferences.locator('.home-recent-link')).toHaveCount(0)
  expect(await (await page.request.get('/api/homepage/recent')).json()).toEqual([])
})

test('手机大图模式实际放大照片，偏好读取和保存失败均可重试', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await account(page.request)
  const group = await circle(page.request, '照片回看')
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const upload = await page.request.post('/api/media', { headers: { [csrf.headerName]: csrf.token }, multipart: { file: { name: 'coast.jpg', mimeType: 'image/jpeg', buffer: readFileSync(resolve('public/images/coast.jpg')) } } })
  await expect(upload).toBeOK()
  const photo = await upload.json()
  const record = await story(page.request, group.id, '海边的风', 'NOTE', [photo.id])
  let failRead = true, failSave = true
  await page.route('**/api/homepage/preferences', async route => {
    if (route.request().method() === 'GET' && failRead) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: '读取测试错误' }) })
    if (route.request().method() === 'PUT' && failSave) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: '保存测试错误' }) })
    return route.continue()
  })
  await page.goto('/')
  await page.locator('details.homepage-preferences > summary').click()
  const preferences = page.getByRole('region', { name: '个性化首页' })
  await expect(preferences.getByRole('alert')).toContainText('首页偏好暂时无法读取')
  await expect(preferences.getByLabel('阅读密度')).toBeDisabled()
  failRead = false; await preferences.getByRole('button', { name: '重试' }).click()
  await expect(preferences.getByLabel('阅读密度')).toBeEnabled()
  const image = page.locator('[data-post-id="' + record.id + '"] .post-images img')
  await image.scrollIntoViewIfNeeded()
  const compact = (await image.boundingBox())!.height
  await selectOption(preferences.getByLabel('阅读密度'), 'LARGE')
  await expect(preferences.getByRole('alert')).toContainText('偏好暂时无法保存')
  failSave = false
  await saved(page, () => preferences.getByRole('button', { name: '重试' }).click())
  await expect(page.locator('.stable-record-list')).toHaveClass(/homepage-large/)
  await image.scrollIntoViewIfNeeded()
  expect((await image.boundingBox())!.height).toBeGreaterThan(compact + 25)
  await noOverflow(page)
  await page.reload(); await panel(page)
  await expect(preferences.getByLabel('阅读密度')).toContainText('大图浏览')
  await preferences.screenshot({ path: '../runtime/homepage-validation-20261126/mobile-panel.png' })
  await noOverflow(page)
})

test('退出后换账号不显示前一个账号的偏好和最近浏览', async ({ page }) => {
  const first = await account(page.request)
  const group = await circle(page.request, '个人浏览范围')
  const record = await story(page.request, group.id, '只属于第一个账号的回看')
  await expect(await write(page.request, 'put', '/api/homepage/preferences', { favoriteCircleIds: [group.id], circleId: group.id, kind: 'NOTE', density: 'LARGE' })).toBeOK()
  await expect(await write(page.request, 'put', '/api/homepage/recent/' + record.id)).toBeOK()
  await page.goto('/'); await panel(page)
  await expect(page.locator('.home-recent-link')).toContainText(record.title)
  await expect(await write(page.request, 'post', '/api/auth/logout')).toBeOK()
  await account(page.request)
  await page.reload()
  let preferences = await panel(page)
  await expect(preferences.getByLabel('查看范围')).toContainText('全部有权限的圈子')
  await expect(preferences.getByLabel('阅读密度')).toContainText('紧凑列表')
  await expect(preferences.locator('.home-recent-link')).toHaveCount(0)
  await expect(await write(page.request, 'post', '/api/auth/logout')).toBeOK()
  await expect(await write(page.request, 'post', '/api/auth/login', first)).toBeOK()
  await page.reload(); preferences = await panel(page)
  await expect(preferences.getByLabel('阅读密度')).toContainText('大图浏览')
  await expect(preferences.locator('.home-recent-link')).toContainText(record.title)
})
