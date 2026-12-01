import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import type { Notification, Post, PostDetail } from '../src/types'

const baseURL = 'http://127.0.0.1:5198'
const longBody = Array.from({ length: 22 }, (_, i) => '第 ' + (i + 1) + ' 段：沿着熟悉的小路慢慢走，记住当时一起看过的风景。').join('\n')
async function write(request: APIRequestContext, method: 'post' | 'put', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function login(request: APIRequestContext, username = 'demo') {
  await expect(await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' })).toBeOK()
}
async function fixture(request: APIRequestContext, kind: 'MEMORY' | 'NOTE' = 'MEMORY', withPhoto = false) {
  const circles = await (await request.get('/api/circles')).json() as { id: number; name: string }[]
  const circle = circles.find(row => row.name === '周末出逃计划')!
  const title = '详情验收 ' + randomUUID().slice(0, 8)
  const mediaIds: string[] = []
  if (withPhoto) {
    const csrf = await (await request.get('/api/auth/csrf')).json()
    const upload = await request.post('/api/media', {
      headers: { [csrf.headerName]: csrf.token },
      multipart: { file: { name: 'detail.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4l8AAAAASUVORK5CYII=', 'base64') } },
    })
    await expect(upload).toBeOK()
    mediaIds.push((await upload.json()).id)
  }
  const response = await write(request, 'post', '/api/posts', { kind, visibility: 'CIRCLE', circleId: circle.id, title, body: longBody, timeLabel: '', location: '', linkUrl: '', mediaIds })
  await expect(response).toBeOK()
  return { circleId: circle.id, post: await response.json() as Post }
}
async function friend(browser: Browser) { const context = await browser.newContext({ baseURL }); await login(context.request, 'xiaolin'); return context }
async function openPost(page: Page, post: Post, path: string) {
  await page.goto(path)
  await page.locator('[data-post-id="' + post.id + '"]').getByRole('button', { name: post.title, exact: true }).click()
  return page.locator('dialog.post-detail-modal[open]')
}
async function interact(request: APIRequestContext, postId: number, type: 'comments' | 'contributions', body: string, extra = {}) {
  const response = await write(request, 'post', '/api/posts/' + postId + '/' + type, { body, mediaIds: [], ...extra })
  await expect(response).toBeOK()
  return await response.json() as PostDetail
}
test.beforeEach(async ({ page }) => { await login(page.request) })

test('正文照片补充评论分段，长文往返展开，底部入口固定并聚焦输入', async ({ page, browser }, testInfo) => {
  const { circleId, post } = await fixture(page.request, 'MEMORY', true)
  expect(post.images.length).toBe(1)
  const other = await friend(browser)
  try {
    await interact(other.request, post.id, 'contributions', longBody)
    await interact(other.request, post.id, 'comments', longBody)
    const dialog = await openPost(page, post, '/circles/' + circleId)
    await expect(dialog.getByRole('region', { name: '正文', exact: true })).toBeVisible()
    await expect(dialog.getByRole('region', { name: /照片 1 张/ })).toBeAttached()
    await expect(dialog.getByRole('region', { name: '朋友的另一段记忆' })).toBeAttached()
    await expect(dialog.getByRole('region', { name: /聊聊这件小事/ })).toBeAttached()
    const body = dialog.locator('#story-post-text')
    await expect(body).not.toContainText('第 22 段')
    await dialog.getByRole('button', { name: '展开正文', exact: true }).click()
    await expect(body).toContainText('第 22 段')
    await dialog.getByRole('button', { name: '收起正文', exact: true }).click()
    await expect(body).not.toContainText('第 22 段')
    for (const selector of ['.contribution-item', '.reply-item']) {
      const item = dialog.locator(selector).first()
      await expect(item.locator('.detail-copy')).not.toContainText('第 22 段')
      await item.getByRole('button', { name: /^展开/ }).click()
      await expect(item.locator('.detail-copy')).toContainText('第 22 段')
    }
    const entrance = dialog.getByRole('button', { name: '写评论', exact: true })
    const initial = await entrance.boundingBox()
    await dialog.locator('.post-detail-scroll').evaluate(el => { el.scrollTop = 0 })
    const current = await entrance.boundingBox()
    expect(Math.abs(initial!.y - current!.y)).toBeLessThan(1)
    await entrance.click()
    await expect(dialog.getByLabel('你的评论', { exact: true })).toBeFocused()
    await dialog.getByRole('button', { name: '补充回忆', exact: true }).click()
    await expect(dialog.getByLabel('你的补充', { exact: true })).toBeFocused()
    await dialog.locator('.post-detail-scroll').evaluate(el => { el.scrollTop = 0 })
    await page.screenshot({ path: testInfo.outputPath('detail-desktop.png') })
  } finally { await other.close() }
})

test('320 到 430 像素固定入口可用，内容无溢出，符合主要无障碍规则', async ({ page }, testInfo) => {
  const { circleId, post } = await fixture(page.request)
  await page.setViewportSize({ width: 390, height: 844 })
  const dialog = await openPost(page, post, '/circles/' + circleId)
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    await dialog.getByRole('button', { name: '写评论', exact: true }).click()
    await expect(dialog.getByLabel('你的评论', { exact: true })).toBeFocused()
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    const bounds = await dialog.getByRole('button', { name: '补充回忆', exact: true }).boundingBox()
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(844)
    await expect(dialog.locator('.modal-header')).toBeInViewport()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await dialog.locator('.post-detail-scroll').evaluate(el => { el.scrollTop = 0 })
  await page.screenshot({ path: testInfo.outputPath('detail-mobile.png') })
  const result = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(result.violations).toEqual([])
})

test('通知展开嵌套回复与补充长文，精确高亮，不滚动背景', async ({ page, browser }) => {
  const { post } = await fixture(page.request), other = await friend(browser)
  try {
    const initial = await interact(page.request, post.id, 'comments', '这是原始讨论'), root = initial.comments.at(-1)!
    const replied = await interact(other.request, post.id, 'comments', longBody, { replyToCommentId: root.id })
    const reply = replied.comments.find(row => row.replyToCommentId === root.id)!
    const supplemented = await interact(other.request, post.id, 'contributions', longBody), contribution = supplemented.contributions.at(-1)!
    await page.goto('/notifications?tab=responses')
    const rows = await (await page.request.get('/api/notifications')).json() as Notification[]
    for (const [type, id, selector] of [['COMMENT', reply.id, 'comment'], ['CONTRIBUTION', contribution.id, 'contribution']] as const) {
      expect(rows.find(row => row.postId === post.id && row.targetType === type && row.activityId === id)).toBeTruthy()
      await page.locator('button.notification-item').filter({ hasText: post.title }).filter({ hasText: type === 'COMMENT' ? '回复了你的评论' : '补充了共同回忆' }).first().click()
      const dialog = page.locator('dialog.post-detail-modal[open]'), target = dialog.locator('#story-' + selector + '-' + id)
      await expect(target).toHaveClass(/interaction-highlight/)
      await expect(target).toBeFocused()
      await expect(target.locator('.detail-copy')).toContainText('第 22 段')
      expect(await page.evaluate(() => document.body.style.position)).toBe('fixed')
      await dialog.getByRole('button', { name: '关闭', exact: true }).click()
    }
  } finally { await other.close() }
})

test('目标删除时保留可见详情并提示，普通日常只有评论入口，归档只读', async ({ page, browser }) => {
  const { circleId, post } = await fixture(page.request, 'NOTE'), other = await friend(browser)
  try {
    const updated = await interact(other.request, post.id, 'comments', '稍后被移除的评论'), comment = updated.comments.at(-1)!
    await page.route('**/api/posts/' + post.id, async route => {
      const response = await route.fetch(), data = await response.json() as PostDetail
      data.comments = data.comments.filter(item => item.id !== comment.id)
      await route.fulfill({ json: data })
    })
    await page.goto('/notifications?tab=responses')
    await page.locator('button.notification-item').filter({ hasText: post.title }).first().click()
    const dialog = page.locator('dialog.post-detail-modal[open]')
    await expect(dialog.locator('.post-detail-target-message')).toContainText('这条互动或照片已删除或暂时不可见')
    await expect(dialog.locator('#story-post')).toBeVisible()
    await expect(dialog.getByRole('button', { name: '补充回忆', exact: true })).toHaveCount(0)
    await dialog.getByRole('button', { name: '关闭', exact: true }).click()
    await page.unroute('**/api/posts/' + post.id)
    await page.route('**/api/posts/' + post.id, async route => {
      const response = await route.fetch(), data = await response.json() as PostDetail
      data.post.canInteract = false
      await route.fulfill({ json: data })
    })
    await openPost(page, post, '/circles/' + circleId)
    await expect(dialog.getByRole('button', { name: '写评论', exact: true })).toHaveCount(0)
    await expect(dialog.locator('.post-detail-actions')).toContainText('圈子已归档')
  } finally { await other.close() }
})

test('圈子和首页加载多页后互动，返回保留原列表、分页和滚动位置', async ({ page }) => {
  const { circleId } = await fixture(page.request)
  for (let i = 0; i < 25; i++) await fixture(page.request, 'NOTE')
  for (const path of ['/circles/' + circleId, '/']) {
    await page.goto(path)
    const cards = page.locator('[data-post-id]')
    await expect(cards.first()).toBeVisible()
    while (await cards.count() <= 20) {
      const previousCount = await cards.count()
      const more = page.getByRole('button', { name: '再往前翻翻', exact: true })
      await more.scrollIntoViewIfNeeded()
      // 圈子首页手动翻页，动态首页滚到入口时会自动加载。
      if (path.startsWith('/circles/')) await more.click()
      await expect.poll(() => cards.count()).toBeGreaterThan(previousCount)
    }
    const card = cards.nth(22), id = await card.getAttribute('data-post-id')
    await card.scrollIntoViewIfNeeded()
    const loadedIds = await cards.evaluateAll(items => items.map(item => item.getAttribute('data-post-id')))
    const before = await page.evaluate(() => window.scrollY)
    await card.locator('.post-title').click()
    const dialog = page.locator('dialog.post-detail-modal[open]')
    await dialog.getByRole('button', { name: '写评论', exact: true }).click()
    await dialog.getByLabel('你的评论', { exact: true }).fill('分页后从详情接上这句评论。')
    await dialog.getByRole('button', { name: '发送留言', exact: true }).click()
    await expect(dialog.locator('.reply-item').last()).toContainText('分页后从详情接上这句评论。')
    await dialog.getByRole('button', { name: '关闭', exact: true }).click()
    const remainingIds = await cards.evaluateAll(items => items.map(item => item.getAttribute('data-post-id')))
    expect(remainingIds).toEqual(expect.arrayContaining(loadedIds))
    await expect(page.locator('[data-post-id="' + id + '"]')).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 3)
    expect(Math.abs(await page.evaluate(() => window.scrollY) - before)).toBeLessThan(3)
  }
})
