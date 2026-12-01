import { test, expect, type APIRequestContext } from '@playwright/test'

async function write(context: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await context.get('/api/auth/csrf')).json()
  const response = await context.post('/api' + path, { headers: { [csrf.headerName]: csrf.token }, data })
  expect(response.ok(), `${path} ${response.status()}: ${response.ok() ? '' : await response.text()}`).toBe(true)
  return response.json()
}
async function login(context: APIRequestContext, username: string) {
  if (username === 'demo') {
    let account: unknown
    await expect.poll(async () => {
      const csrf = await (await context.get('/api/auth/csrf')).json()
      const response = await context.post('/api/auth/login', { headers: { [csrf.headerName]: csrf.token }, data: { username, password: 'Between2026!' } })
      if (response.ok()) account = await response.json()
      return response.status()
    }, { timeout: 120000, intervals: [3000, 5000] }).toBe(200)
    return account as { id: number }
  }
  return write(context, '/auth/login', { username, password: 'Between2026!' })
}

test('真实评论和补充合并为一张卡片，展开不误读，逐条打开后才已读', async ({ page, playwright }, testInfo) => {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  const me = await login(page.request, 'demo')
  const circles = await (await page.request.get('/api/circles')).json()
  const circleId = circles.find((circle: { ownerId: number; name: string }) => circle.ownerId === me.id && circle.name === '周末出逃计划').id
  const title = '合并通知验收-' + Date.now()
  const post = await write(page.request, '/posts', { kind: 'MEMORY', visibility: 'CIRCLE', circleId, title, body: '把朋友的回应放在一起。', timeLabel: '', location: '', linkUrl: '', mediaIds: [] })
  const actors = []
  try {
    for (const [index, username] of ['xiaolin', 'ayu', 'xiaoxia'].entries()) {
      const context = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL })
      actors.push(context)
      await login(context, username)
      await write(context, `/posts/${post.id}/${index === 2 ? 'contributions' : 'comments'}`, { body: '第' + index + '位朋友的回应', mediaIds: [] })
      if (index === 0) await write(context, `/posts/${post.id}/comments`, { body: '同一朋友再回应一次' })
    }
    const endpoint = '/api/notifications/groups/page'
    const list = await (await page.request.get(endpoint)).json()
    const grouped = list.items.find((item: { latest: { postId: number } }) => item.latest.postId === post.id)
    expect(grouped.count).toBe(4); expect(grouped.actorCount).toBe(3); expect(grouped.unreadCount).toBe(4)
    await page.goto('/notifications?tab=responses')
    const card = page.locator(`[data-notification-group="${grouped.id}"]`)
    await expect(card).toHaveCount(1)
    await expect(card.locator('.response-group-title')).toContainText('等 3 位朋友回应了你的记录')
    await expect(card.locator('.notification-item')).toHaveClass(/unread/)
    await card.getByRole('button', { name: '查看 4 条回应', exact: true }).click()
    await expect(card.locator('.response-detail')).toHaveCount(4)
    expect((await (await page.request.get(`/api/notifications/groups/${grouped.id}/items`)).json()).items.every((item: { read: boolean }) => !item.read)).toBe(true)
    await card.locator('.notification-item').click()
    await expect(page.locator('dialog[open]').filter({ has: page.getByText(title, { exact: true }) })).toBeVisible()
    await expect.poll(async () => {
      const response = await (await page.request.get(`/api/notifications/groups/${grouped.id}/items`)).json()
      return response.items.filter((item: { read: boolean }) => item.read).length
    }).toBe(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await expect(card.locator('.notification-item')).toHaveClass(/unread/)
    await expect(card.getByRole('button', { name: '收起回应', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '标记当前分类已读', exact: true })).toHaveCount(0)
    const details = await (await page.request.get(`/api/notifications/groups/${grouped.id}/items`)).json()
    for (const item of details.items.filter((item: { read: boolean }) => !item.read)) {
      await card.locator(`.response-detail[data-notification-id="${item.id}"]`).click()
      await expect.poll(async () => {
        const response = await (await page.request.get(`/api/notifications/groups/${grouped.id}/items`)).json()
        return response.items.find((row: { id: number }) => row.id === item.id).read
      }).toBe(true)
      await page.keyboard.press('Escape')
      await expect(page.locator('dialog[open]')).toHaveCount(0)
    }
    await expect.poll(async () => {
      const response = await (await page.request.get(endpoint)).json()
      return response.items.find((item: { latest: { postId: number } }) => item.latest.postId === post.id).unreadCount
    }).toBe(0)
    await write(actors[1], `/posts/${post.id}/comments`, { body: '已读后又有新回应' })
    await page.getByRole('button', { name: '刷新通知', exact: true }).click()
    const renewed = page.locator('[data-notification-group]').filter({ hasText: title })
    await expect(renewed.locator('.notification-item')).toHaveClass(/unread/)
    await expect.poll(async () => {
      const summary = await (await page.request.get('/api/notifications/unread')).json()
      const count = summary.categories.comments + summary.categories.mentions + summary.categories.contributions
      return page.getByRole('group', { name: '通知分类', exact: true }).getByRole('button', { name: /^朋友互动/ }).innerText().then(text => ({ text, count }))
    }).toEqual(expect.objectContaining({ text: expect.stringMatching(/朋友互动\s*2/), count: 2 }))
    await expect(renewed.getByRole('button', { name: '查看 5 条回应', exact: true })).toBeVisible()
    await renewed.getByRole('button', { name: '查看 5 条回应', exact: true }).click()
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 960 })
      const avatar = await renewed.locator('.response-detail .avatar').first().boundingBox()
      expect(avatar?.width).toBe(28)
      expect(avatar?.height).toBe(28)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }
    await page.setViewportSize({ width: 390, height: 960 })
    await page.screenshot({ path: testInfo.outputPath('grouping-mobile.png'), fullPage: true })
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.screenshot({ path: testInfo.outputPath('grouping-desktop.png'), fullPage: true })
  } finally { await Promise.all(actors.map(context => context.dispose())) }
})

test('分类继续合并并保持类型隔离，桌面铃铛同样合并，加载失败可以重试', async ({ page }) => {
  await login(page.request, 'demo')
  let fail = true
  await page.route('**/api/notifications/groups/page**', async route => {
    if (fail) { await route.fulfill({ status: 503, json: { message: '暂时无法取回合并回应' } }); return }
    await route.continue()
  })
  await page.goto('/notifications?tab=responses')
  await expect(page.getByRole('alert').filter({ hasText: '暂时无法取回合并回应' })).toBeVisible()
  fail = false
  await page.getByRole('button', { name: '重试加载回应', exact: true }).click()
  await expect(page.locator('[data-notification-group]').first()).toBeVisible()
  await page.getByRole('group', { name: '通知分类', exact: true }).getByRole('button', { name: /^评论与回复/ }).click()
  const response = await (await page.request.get('/api/notifications/groups/page?category=comments')).json()
  expect(response.items.every((item: { latest: { kind: string } }) => ['COMMENT', 'REPLY'].includes(item.latest.kind))).toBe(true)
  await expect(page.getByRole('region', { name: '合并回应通知', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  const preview = page.getByRole('region', { name: '通知预览', exact: true })
  await preview.getByRole('button', { name: /^朋友互动/ }).click()
  await expect(preview.locator('[data-notification-group]').first()).toBeVisible()
  const ids = await preview.locator('[data-notification-group]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-notification-group')))
  expect(new Set(ids).size).toBe(ids.length)
  expect(ids.length).toBeLessThanOrEqual(3)
})
