import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import type { Notification, Post, PostDetail } from '../src/types'

const baseURL = 'http://127.0.0.1:5207'
const longBody = Array.from({ length: 24 }, (_, i) => '第 ' + (i + 1) + ' 段：沿着熟悉的小路慢慢走，记住一起看过的风景。').join(String.fromCharCode(10))
async function write(context: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await context.get('/api/auth/csrf')).json()
  const response = await context.post('/api' + path, { headers: { [csrf.headerName]: csrf.token }, data })
  await expect(response).toBeOK()
  return response.json()
}
async function login(context: APIRequestContext, username = 'demo') { return write(context, '/auth/login', { username, password: 'Between2026!' }) }
async function friend(browser: Browser) { const context = await browser.newContext({ baseURL }); await login(context.request, 'xiaolin'); return context }
async function fixture(page: Page, browser: Browser, reply = false) {
  const circles = await (await page.request.get('/api/circles')).json() as { id: number; name: string }[]
  const circleId = circles.find(item => item.name === '周末出逃计划')!.id
  const record = await write(page.request, '/posts', { kind: 'MEMORY', visibility: 'CIRCLE', circleId, title: '通知定位 ' + randomUUID().slice(0, 8), body: longBody, timeLabel: '', location: '', linkUrl: '', mediaIds: [] }) as Post
  const other = await friend(browser)
  try {
    let rootId: number | undefined
    if (reply) { const data = await write(page.request, '/posts/' + record.id + '/comments', { body: '原始讨论' }) as PostDetail; rootId = data.comments.at(-1)!.id }
    const data = await write(other.request, '/posts/' + record.id + '/comments', { body: longBody, replyToCommentId: rootId }) as PostDetail
    const comment = data.comments.at(-1)!
    const items = await (await page.request.get('/api/notifications')).json() as Notification[]
    const notification = items.find(item => item.postId === record.id && item.activityId === comment.id)!
    expect(notification).toBeTruthy()
    return { record, circleId, comment, notification }
  } finally { await other.close() }
}
async function unread(context: APIRequestContext, id: number) { return !(await (await context.get('/api/notifications/' + id)).json() as Notification).read }
function card(page: Page, id: number) { return page.locator('button.notification-item[data-notification-id="' + id + '"]') }
const dialog = (page: Page) => page.locator('dialog.post-detail-modal[open]')
const tick = (page: Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
test.beforeEach(async ({ page }) => { await login(page.request) })

test('嵌套回复精确展开，目标绘制后才逐条已读，返回与前进保留分类', async ({ page, browser }) => {
  const item = await fixture(page, browser, true)
  let detailReads = 0, readWrites = 0, visibleAtWrite = false
  page.on('request', request => { if (request.method() === 'GET' && new URL(request.url()).pathname === '/api/posts/' + item.record.id) detailReads++ })
  await page.route('**/api/notifications/' + item.notification.id + '/read', async route => {
    readWrites++
    visibleAtWrite = await page.evaluate(id => {
      const target = document.getElementById('story-comment-' + id), container = document.querySelector('.post-detail-scroll')
      if (!target || !container) return false
      const rect = target.getBoundingClientRect(), bounds = container.getBoundingClientRect()
      return !!target.closest('dialog')?.open && document.visibilityState === 'visible' && rect.bottom > bounds.top && rect.top < bounds.bottom
    }, item.comment.id)
    await route.continue()
  })
  await page.goto('/notifications?tab=comments')
  expect(await unread(page.request, item.notification.id)).toBe(true)
  await card(page, item.notification.id).click()
  await expect(page).toHaveURL(new RegExp('tab=comments&notification=' + item.notification.id + '$'))
  const target = dialog(page).locator('#story-comment-' + item.comment.id)
  await expect(target).toBeVisible(); await expect(target).toHaveClass(/interaction-highlight/)
  await expect(target).toContainText('第 24 段')
  await expect.poll(() => unread(page.request, item.notification.id)).toBe(false)
  expect(visibleAtWrite).toBe(true); expect(detailReads).toBe(1); expect(readWrites).toBe(1)
  await page.goBack(); await expect(dialog(page)).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp('/notifications[?]tab=comments$'))
  await page.goForward(); await expect(target).toBeVisible()
  expect(detailReads).toBe(2); expect(readWrites).toBe(1)
  await dialog(page).getByRole('button', { name: '关闭', exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/notifications[?]tab=comments$'))
  await expect(page.getByRole('button', { name: '标记当前分类已读', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /已加载回应标为已读|本页标为已读/ })).toHaveCount(0)
})

test('通知解析失败与目标详情失败保留未读，重试成功后才写入', async ({ page, browser }) => {
  const item = await fixture(page, browser)
  let failResolution = true, failDetail = true
  await page.route('**/api/notifications/' + item.notification.id, route => failResolution
    ? route.fulfill({ status: 500, json: { message: '通知暂时取回失败' } }) : route.continue())
  await page.route('**/api/posts/' + item.record.id, route => failDetail
    ? route.fulfill({ status: 500, json: { message: '记录暂时取回失败' } }) : route.continue())
  await page.goto('/notifications?tab=responses')
  await card(page, item.notification.id).click()
  const failed = page.getByRole('dialog', { name: '打开通知记录', exact: true })
  await expect(failed).toContainText('通知暂时取回失败'); expect(await unread(page.request, item.notification.id)).toBe(true)
  failResolution = false; await failed.getByRole('button', { name: '重试打开通知', exact: true }).click()
  await expect(dialog(page)).toContainText('记录暂时取回失败'); expect(await unread(page.request, item.notification.id)).toBe(true)
  failDetail = false; await dialog(page).getByRole('button', { name: '重试加载记录', exact: true }).click()
  await expect(dialog(page).locator('#story-comment-' + item.comment.id)).toBeVisible()
  await expect.poll(() => unread(page.request, item.notification.id)).toBe(false)
})

test('加载中提前关闭和迟到详情均不写已读，浏览器前进可以重新打开', async ({ page, browser }) => {
  const item = await fixture(page, browser)
  let release!: () => void, started!: () => void, lateFinished!: () => void, reads = 0, hold = true
  const delayed = new Promise<void>(resolve => { release = resolve }), incoming = new Promise<void>(resolve => { started = resolve }), finished = new Promise<void>(resolve => { lateFinished = resolve })
  await page.route('**/api/posts/' + item.record.id, async route => {
    if (!hold) { await route.continue(); return }
    const response = await route.fetch(); started(); await delayed
    await route.fulfill({ response }); lateFinished()
  })
  page.on('request', request => { if (request.method() === 'PUT' && request.url().endsWith('/notifications/' + item.notification.id + '/read')) reads++ })
  await page.goto('/notifications?tab=comments'); await card(page, item.notification.id).click(); await incoming
  await dialog(page).getByRole('button', { name: '关闭', exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/notifications[?]tab=comments$'))
  release(); await finished; await tick(page)
  expect(reads).toBe(0); expect(await unread(page.request, item.notification.id)).toBe(true)
  hold = false; await page.goForward()
  await expect(dialog(page).locator('#story-comment-' + item.comment.id)).toBeVisible()
  await expect.poll(() => unread(page.request, item.notification.id)).toBe(false); expect(reads).toBe(1)
})

test('失效评论保留记录与未读，已读保存失败可在目标可见时重试', async ({ page, browser }) => {
  const item = await fixture(page, browser)
  let missing = true, failRead = true
  await page.route('**/api/posts/' + item.record.id, async route => {
    const response = await route.fetch(), data = await response.json() as PostDetail
    if (missing) data.comments = data.comments.filter(row => row.id !== item.comment.id)
    await route.fulfill({ json: data })
  })
  await page.route('**/api/notifications/' + item.notification.id + '/read', route => failRead
    ? route.fulfill({ status: 500, json: { message: '已读状态保存失败' } }) : route.continue())
  await page.goto('/notifications?tab=comments'); await card(page, item.notification.id).click()
  await expect(dialog(page).locator('.post-detail-target-message')).toContainText('这条互动或照片已删除或暂时不可见')
  expect(await unread(page.request, item.notification.id)).toBe(true)
  await page.keyboard.press('Escape'); await expect(dialog(page)).toHaveCount(0)
  missing = false; await card(page, item.notification.id).click()
  await expect(dialog(page).getByRole('alert')).toContainText('已读状态暂未保存')
  expect(await unread(page.request, item.notification.id)).toBe(true)
  failRead = false; await dialog(page).getByRole('button', { name: '重试保存已读状态', exact: true }).click()
  await expect.poll(() => unread(page.request, item.notification.id)).toBe(false)
})

test('多页通知返回保留分页和滚动，直接访问通知地址后关闭仍回到同一分类', async ({ page, browser }) => {
  const item = await fixture(page, browser), groups = Array.from({ length: 30 }, (_, index) => ({
    id: 900000 + index, latest: { ...item.notification, id: 900000 + index, postId: 800000 + index, postTitle: '通知分页样本 ' + index },
    actors: [item.notification.actor], actorCount: 1, count: 1, unreadCount: 1,
  })).reverse()
  groups[0] = { ...groups[0]!, id: item.notification.id, latest: item.notification }
  let pageReads = 0
  await page.route('**/api/notifications/groups/page**', async route => {
    pageReads++
    const cursor = new URL(route.request().url()).searchParams.get('cursor')
    await route.fulfill({ json: { items: cursor ? groups.slice(24) : groups.slice(0, 24), nextCursor: cursor ? null : 12345, unreadCount: 30 } })
  })
  await page.goto('/notifications?tab=responses')
  // 滚到首屏末尾触发自动续页，避免与按钮进入视口后的自动加载竞争。
  await page.locator('[data-notification-group]').nth(23).scrollIntoViewIfNeeded()
  await expect(page.locator('[data-notification-group]')).toHaveCount(30)
  const ids = await page.locator('[data-notification-group]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-notification-group')))
  const target = card(page, item.notification.id); await target.scrollIntoViewIfNeeded()
  const top = await page.evaluate(() => scrollY), readsBefore = pageReads
  await target.click(); await expect(dialog(page).locator('#story-comment-' + item.comment.id)).toBeVisible()
  await expect.poll(() => unread(page.request, item.notification.id)).toBe(false)
  await page.goBack(); await expect(dialog(page)).toHaveCount(0)
  await expect.poll(() => page.evaluate(value => Math.abs(scrollY - value), top)).toBeLessThan(3)
  expect(await page.locator('[data-notification-group]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-notification-group')))).toEqual(ids)
  expect(pageReads).toBe(readsBefore)
  await page.goto('/notifications?tab=comments&notification=' + item.notification.id)
  await expect(dialog(page).locator('#story-comment-' + item.comment.id)).toBeVisible()
  await page.keyboard.press('Escape'); await expect(page).toHaveURL(new RegExp('/notifications[?]tab=comments$'))
})

test('桌面铃铛从首页定位，窄屏通知保留分类且没有横向溢出', async ({ page, browser }) => {
  const item = await fixture(page, browser)
  await page.setViewportSize({ width: 1440, height: 960 }); await page.goto('/')
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  const preview = page.getByRole('region', { name: '通知预览', exact: true })
  await preview.getByRole('group', { name: '通知分组', exact: true }).getByRole('button', { name: '朋友互动', exact: true }).click()
  await preview.getByRole('combobox', { name: '通知分类', exact: true }).click()
  await page.getByRole('listbox', { name: '通知分类', exact: true }).getByRole('option', { name: /^评论与回复/ }).click()
  await preview.locator('button[data-notification-id="' + item.notification.id + '"]').click()
  await expect(preview).not.toBeVisible()
  await expect(dialog(page).locator('#story-comment-' + item.comment.id)).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/'); expect(new URL(page.url()).searchParams.get('notification')).toBe(String(item.notification.id))
  await page.keyboard.press('Escape'); await expect(page).toHaveURL(baseURL + '/')
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/notifications?tab=comments')
  await card(page, item.notification.id).click(); await expect(dialog(page).locator('#story-comment-' + item.comment.id)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.keyboard.press('Escape'); await expect(page).toHaveURL(new RegExp('/notifications[?]tab=comments$'))
})
