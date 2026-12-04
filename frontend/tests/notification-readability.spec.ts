import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { openAccessibility } from './helpers/accessibility'

async function fixture(page: Page, security = false) {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  await expect(await page.request.post('/api/auth/login', {
    headers: { [csrf.headerName]: csrf.token }, data: { username: 'demo', password: 'Between2026!' },
  })).toBeOK()
  let read = false
  const writes: string[] = []
  let failGroups = false
  page.on('request', request => {
    if (request.method() !== 'GET' && /notifications.*read/.test(request.url())) writes.push(request.url())
  })
  const actor = { id: 2, displayName: '一起散步的朋友', avatarColor: 'sage' }
  const groups = () => [2, 1].map((id, index) => ({
    id: 900 + id, actors: [actor], actorCount: 1, count: 1, unreadCount: !read && !index ? 1 : 0,
    latest: { id: 900 + id, postId: 800 + id, actor, kind: 'COMMENT',
      body: '记得那天一起走过的小路，也记得你说过的那些话。',
      postTitle: '周末一起散步时留下的很长很长的记录标题',
      createdAt: '2026-12-01T01:00:00Z', read: read || !!index },
  }))
  const counts = () => ({ items: 0, capsules: 0, occasions: 0, requests: 0, announcements: 0,
    comments: read ? 0 : 1, mentions: 0, contributions: 0, activities: 0,
    security: security ? 1 : 0, responses: read ? 0 : 1 })
  await page.route('**/api/notifications/unread', route => route.fulfill({ json: { total: security ? 2 : 1, categories: counts() } }))
  await page.route('**/api/notifications/groups/page**', route => failGroups
    ? route.fulfill({ status: 503, json: { message: '回应暂时没有取回，请稍后重试。' } })
    : route.fulfill({ json: { items: groups(), unreadCount: read ? 0 : 1 } }))
  await page.route('**/api/notifications/categories/responses/read', route => {
    read = true
    return route.fulfill({ json: { category: 'responses', markedCount: 1, ids: [902], announcements: [] } })
  })
  await page.route('**/api/auth/security/events**', route => route.fulfill({ json: { items: security ? [{
    id: 99, kind: 'SECURITY', title: '新设备登录', body: '请确认这是你本人操作。',
    deviceName: 'Chrome', addressHint: '本地网络', alert: true, read: false, createdAt: '2026-12-01T01:00:00Z',
  }] : [] } }))
  return { writes, fail: (value: boolean) => { failGroups = value } }
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
}

test('默认朋友互动直接出现，预览不误标，全部已读同步卡片且键盘可返回', async ({ page }, info) => {
  const state = await fixture(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const bell = page.getByRole('button', { name: '查看通知', exact: true })
  await bell.focus()
  await page.keyboard.press('Enter')
  const panel = page.getByRole('region', { name: '通知预览', exact: true })
  await expect(panel.getByRole('button', { name: '朋友互动', exact: true })).toBeFocused()
  await expect(panel.locator('[data-notification-group]')).toHaveCount(2)
  await expect(panel.getByRole('combobox', { name: '通知分类', exact: true })).toHaveCount(0)
  await expect(panel).not.toContainText('打开具体内容后自动已读')
  await expect(panel).not.toContainText('同一记录当天的回应合并展示')
  const unread = panel.locator('.notice-preview-item.unread')
  expect(await unread.evaluate(node => getComputedStyle(node).borderInlineStartWidth)).toBe('3px')
  expect(await unread.locator('[aria-label="未读"]').evaluate(node => node.getBoundingClientRect().width)).toBe(8)
  const seen = panel.locator('.notice-preview-item:not(.unread)')
  expect(await seen.evaluate(node => getComputedStyle(node).borderInlineStartColor)).not.toBe(
    await unread.evaluate(node => getComputedStyle(node).borderInlineStartColor))
  expect(state.writes).toEqual([])
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([])
  await page.screenshot({ path: info.outputPath('preview-desktop.png') })
  await panel.getByRole('button', { name: '全部已读', exact: true }).click()
  await expect(panel.locator('.notice-preview-item.unread')).toHaveCount(0)
  await expect(panel.getByRole('button', { name: '全部已读', exact: true })).toHaveCount(0)
  expect(state.writes).toHaveLength(1)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(bell).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(panel.locator('.notification-preview-heading h3')).toHaveText('朋友互动')
  await expect(panel.getByRole('combobox', { name: '通知分类', exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
})

test('安全未读优先，筛选加载失败保留错误形状且可重试', async ({ page }) => {
  const state = await fixture(page, true)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  const panel = page.getByRole('region', { name: '通知预览', exact: true })
  await expect(panel.locator('.notification-preview-heading h3')).toHaveText('账号安全')
  await expect(panel.getByText('新设备登录', { exact: true })).toBeVisible()
  state.fail(true)
  await panel.getByRole('button', { name: '朋友互动', exact: true }).click()
  const error = panel.getByRole('alert').filter({ hasText: '回应暂时没有取回' })
  await expect(error).toBeVisible()
  expect(await error.evaluate(node => getComputedStyle(node).borderInlineStartWidth)).toBe('3px')
  expect(await error.evaluate(node => getComputedStyle(node).color)).toBe('rgb(134, 39, 31)')
  state.fail(false)
  await panel.getByRole('button', { name: '重试加载回应', exact: true }).click()
  await expect(panel.locator('[data-notification-group]')).toHaveCount(2)
  await expect(error).toHaveCount(0)
  expect(state.writes).toEqual([])
  await page.emulateMedia({ forcedColors: 'active' })
  expect(await panel.locator('.notice-preview-item.unread').evaluate(node => getComputedStyle(node).borderInlineStartWidth)).toBe('3px')
})

for (const width of [320, 390, 430, 1440]) {
  test.describe('通知阅读 ' + width + 'px', () => {
    test.use({ hasTouch: width < 700, isMobile: width < 700 })
    test('摘要时间徽标可读，触摸入口与大字模式均不溢出', async ({ page }, info) => {
      const state = await fixture(page)
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      const bell = page.getByRole('button', { name: '查看通知', exact: true })
      expect((await bell.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await bell.click()
      if (width < 700) await expect(page).toHaveURL(/notifications[?]tab=responses/)
      const container = width < 700 ? page.locator('main') : page.getByRole('region', { name: '通知预览', exact: true })
      await expect(container.locator('[data-notification-group]')).toHaveCount(2)
      for (const selector of ['.response-group-body', '.response-group-meta > span']) {
        const sizes = await container.locator(selector).evaluateAll(nodes => nodes.map(node => parseFloat(getComputedStyle(node).fontSize)))
        expect(sizes.length).toBeGreaterThan(0)
        expect(sizes.every(size => size >= 13)).toBe(true)
      }
      expect(await bell.locator('.notification-count').evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(12)
      await noOverflow(page)
      const clipping = await container.locator('.response-group-meta').evaluateAll(nodes => nodes.map(node => ({
        width: node.clientWidth, scroll: node.scrollWidth, html: node.outerHTML,
        children: [...node.children].map(child => ({
          name: child.className, width: child.getBoundingClientRect().width,
          shrink: getComputedStyle(child).flexShrink, basis: getComputedStyle(child).flexBasis,
          fontSize: getComputedStyle(child).fontSize,
        })),
      })).filter(item => item.scroll > item.width + 1))
      expect(clipping).toEqual([])
      await page.screenshot({ path: info.outputPath('notifications-' + width + '.png') })
      if (width >= 700) await page.keyboard.press('Escape')
      await openAccessibility(page)
      await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
      await page.getByRole('checkbox', { name: /高对比度/ }).check()
      await page.keyboard.press('Escape')
      if (width >= 700) await bell.click()
      await expect(container.locator('.response-group-body').first()).toBeVisible()
      await noOverflow(page)
      const bad = await container.locator('.response-group-meta').evaluateAll(nodes => nodes.filter(node => node.scrollWidth > node.clientWidth + 1).length)
      expect(bad).toBe(0)
      expect(state.writes).toEqual([])
      if (width === 320) {
        expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([])
        await page.screenshot({ path: info.outputPath('notifications-320-large.png') })
      }
      await page.evaluate(() => { document.documentElement.style.fontSize = '32px' })
      await noOverflow(page)
      expect(await container.locator('.response-group-body').first().evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(26)
    })
  })
}

test('真实朋友评论从预览定位到内容，关闭后返回原页，手机仍直达通知中心', async ({ page, browser, baseURL }) => {
  const write = async (request: typeof page.request, path: string, data: unknown) => {
    const csrf = await (await request.get('/api/auth/csrf')).json()
    const response = await request.post('/api' + path, { headers: { [csrf.headerName]: csrf.token }, data })
    await expect(response).toBeOK()
    return response.json()
  }
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, '/auth/login', { username: 'demo', password: 'Between2026!' })
  const circles = await (await page.request.get('/api/circles')).json()
  const circleId = circles.find((circle: { name: string }) => circle.name === '周末出逃计划').id
  const post = await write(page.request, '/posts', { kind: 'MEMORY', visibility: 'CIRCLE', circleId,
    title: '通知可读性真实跳转 ' + Date.now(), body: '沿着熟悉的小路，留住这次共同的回忆。',
    timeLabel: '', location: '', linkUrl: '', mediaIds: [] })
  const friend = await browser.newContext({ baseURL })
  try {
    await write(friend.request, '/auth/login', { username: 'xiaolin', password: 'Between2026!' })
    const detail = await write(friend.request, '/posts/' + post.id + '/comments', { body: '这次散步我也记得。' })
    const commentId = detail.comments.at(-1).id
    const notifications = await (await page.request.get('/api/notifications')).json()
    const notification = notifications.find((item: { postId: number }) => item.postId === post.id)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await page.getByRole('button', { name: '查看通知', exact: true }).click()
    const preview = page.getByRole('region', { name: '通知预览', exact: true })
    await preview.getByRole('button', { name: '朋友互动', exact: true }).click()
    const card = preview.locator('[data-notification-id="' + notification.id + '"]')
    await expect(card).toBeVisible()
    expect((await (await page.request.get('/api/notifications/' + notification.id)).json()).read).toBe(false)
    await card.click()
    const dialog = page.locator('dialog.post-detail-modal[open]')
    await expect(dialog.locator('#story-comment-' + commentId)).toBeVisible()
    await expect(preview).toHaveCount(0)
    await expect.poll(async () => (await (await page.request.get('/api/notifications/' + notification.id)).json()).read).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(baseURL + '/')
    await page.setViewportSize({ width: 320, height: 900 })
    await page.getByRole('button', { name: '查看通知', exact: true }).click()
    await expect(page).toHaveURL(/[/]notifications[?]tab=/)
    await expect(preview).toHaveCount(0)
    await noOverflow(page)
  } finally { await friend.close() }
})

test('成功反馈保留勾形图标，错误文案使用清晰边线与红色区分', async ({ page }) => {
  await fixture(page)
  await page.goto('/saved')
  await page.getByRole('button', { name: '新建收藏夹', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '新建收藏夹', exact: true })
  await dialog.getByLabel('收藏夹名称', { exact: true }).fill('通知状态验收 ' + Date.now())
  await dialog.getByRole('button', { name: '保存收藏夹', exact: true }).click()
  const success = page.locator('.toast[role="status"]')
  await expect(success).toBeVisible()
  await expect(success.locator('svg')).toHaveCount(1)
  const successColor = await success.evaluate(node => getComputedStyle(node).backgroundColor)
  await page.route('**/api/bookmark-folders', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 503, json: { message: '暂时没有保存成功，请重试。' } })
    : route.continue())
  await page.getByRole('button', { name: '新建收藏夹', exact: true }).click()
  await dialog.getByLabel('收藏夹名称', { exact: true }).fill('失败提示验收')
  await dialog.getByRole('button', { name: '保存收藏夹', exact: true }).click()
  const error = dialog.getByRole('alert')
  await expect(error).toContainText('暂时没有保存成功')
  expect(await error.evaluate(node => getComputedStyle(node).borderInlineStartWidth)).toBe('3px')
  expect(await error.evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe(successColor)
  await expect(dialog.getByLabel('收藏夹名称', { exact: true })).toHaveValue('失败提示验收')
})
