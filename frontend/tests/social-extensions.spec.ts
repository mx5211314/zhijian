import { test, expect, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
  await expect(response).toBeOK()
  return response
}
async function login(request: APIRequestContext, username: string) {
  await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' })
}
async function publish(request: APIRequestContext, title: string, enroll = true) {
  const post = await (
    await write(request, 'post', '/api/posts', {
      kind: 'NOTE',
      visibility: 'SELF',
      title,
      body: '只由作者主动公开的摄影故事',
      timeLabel: '',
      location: '不公开的私人地点',
      linkUrl: '',
      mediaIds: [],
    })
  ).json()
  await write(request, 'post', '/api/posts/' + post.id + '/publish-public', {
    revision: post.revision,
    confirmed: true,
    includeTime: false,
    includeLocation: false,
    includeLink: false,
  })
  if (enroll)
    await write(request, 'put', '/api/posts/' + post.id + '/discovery', {
      revision: post.revision,
      confirmed: true,
      tags: ['摄影'],
    })
  return post
}
test('分享预览的发现授权默认关闭，可独立加入和撤回', async ({ page }) => {
  await login(page.request, 'demo')
  const title = '授权边界 ' + randomUUID().slice(0, 8)
  const post = await publish(page.request, title, false)
  await page.goto('/profile')
  const card = page.locator('[data-post-id="' + post.id + '"]')
  await card.locator('summary[aria-label="记录更多操作"]').click()
  await card.getByRole('button', { name: '创建公开链接', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '创建公开链接 · 持链接的人可查看' })
  await expect(
    modal.getByRole('checkbox', { name: '我已检查公开预览，确认加入公开搜索与推荐' }),
  ).not.toBeChecked()
  await expect(modal.getByRole('button', { name: '加入公开发现', exact: true })).toBeDisabled()
  await modal.getByLabel('兴趣标签').fill('摄影，散步')
  await modal.getByRole('checkbox', { name: '我已检查公开预览，确认加入公开搜索与推荐' }).check()
  await modal.getByRole('button', { name: '加入公开发现', exact: true }).click()
  await expect(modal.getByText('已加入公开发现', { exact: true })).toBeVisible()
  await modal.getByRole('button', { name: '退出公开发现' }).click()
  await expect(modal.getByText('已加入公开发现', { exact: true })).toHaveCount(0)
  await expect(modal.getByLabel('公开链接', { exact: true })).toHaveValue(/share[/]/)
})
test('公开搜索、关注、兴趣和独立公开活动形成完整流程', async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  const authorContext = await browser.newContext({ baseURL })
  try {
    await login(authorContext.request, 'demo')
    const title = '公开发现流程 ' + randomUUID().slice(0, 8)
    await publish(authorContext.request, title)
    await login(page.request, 'xiaolin')
    await page.goto('/discover')
    await page.getByLabel('搜索公开内容').fill(title)
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await expect(page.locator('.discovery-post')).toHaveCount(1)
    await expect(page.locator('.discovery-post')).not.toContainText('不公开的私人地点')
    await page.screenshot({ path: testInfo.outputPath('discover-desktop.png'), fullPage: true })
    const follow = page
      .locator('.discovery-post')
      .getByRole('button', { name: '关注', exact: true })
    if (await follow.count()) await follow.click()
    await expect(
      page.locator('.discovery-post').getByRole('button', { name: '已关注', exact: true }),
    ).toBeVisible()
    await page.getByRole('button', { name: '关注的作者', exact: true }).click()
    await expect(page.locator('.discovery-post')).toHaveCount(1)
    await page.getByRole('button', { name: '我的兴趣' }).click()
    await page.getByLabel('你的兴趣').fill('摄影')
    await page.getByRole('button', { name: '保存兴趣', exact: true }).click()
    await page.getByRole('button', { name: '兴趣推荐', exact: true }).click()
    await expect(page.locator('.discovery-post')).toHaveCount(1)
    await page.getByRole('tab', { name: '公开活动', exact: true }).click()
    await page.getByRole('button', { name: '发起公开活动', exact: true }).click()
    const editor = page.getByRole('dialog', { name: '发起公开活动' })
    const eventTitle = '一起拍秋天 ' + randomUUID().slice(0, 8)
    await editor.getByLabel('活动标题', { exact: true }).fill(eventTitle)
    await editor
      .getByLabel('活动说明', { exact: true })
      .fill('独立填写的公开活动，与私密圈子无关。')
    await editor.getByLabel('兴趣标签').fill('摄影')
    await expect(editor.getByRole('button', { name: '确认公开活动', exact: true })).toBeDisabled()
    await editor.getByRole('checkbox').check()
    await editor.getByRole('button', { name: '确认公开活动', exact: true }).click()
    await expect(editor).not.toBeVisible()
    await page.getByLabel('搜索公开内容').fill(eventTitle)
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await page.getByRole('tab', { name: '我发起的活动' }).click()
    const card = page.locator('.public-activity-card').filter({ hasText: eventTitle })
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: '撤回', exact: true }).click()
    await page
      .getByRole('alertdialog', { name: '撤回这场公开活动？' })
      .getByRole('button', { name: '撤回公开活动', exact: true })
      .click()
    await expect(card).toContainText('已撤回')
  } finally {
    await authorContext.close()
  }
})
test('公开活动在缺少 randomUUID 时保留原提交重试，丢失响应不会重复创建', async ({ page }) => {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await login(page.request, 'demo')
  await page.addInitScript(() => {
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  })
  await page.goto('/discover')
  await page.getByRole('tab', { name: '公开活动', exact: true }).click()
  await page.getByRole('button', { name: '发起公开活动', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '发起公开活动', exact: true })
  const title = '原提交重试 ' + randomUUID().slice(0, 8)
  await editor.getByLabel('活动标题', { exact: true }).fill(title)
  await editor.getByRole('checkbox').check()
  const submitted: unknown[] = []
  let responseLost = false
  await page.route('**/api/discovery/activities', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    submitted.push(route.request().postDataJSON())
    const response = await route.fetch()
    expect(response.ok()).toBe(true)
    if (!responseLost) {
      responseLost = true
      await route.abort('connectionfailed')
    } else await route.fulfill({ response })
  })
  await editor.getByRole('button', { name: '确认公开活动', exact: true }).click()
  const retry = editor.getByRole('button', { name: '重试原提交', exact: true })
  await expect(retry).toBeEnabled()
  await retry.click()
  await expect(editor).not.toBeVisible()
  expect(submitted).toHaveLength(2)
  expect(submitted[1]).toEqual(submitted[0])
  const list = await (
    await page.request.get('/api/discovery/activities', { params: { mine: true, search: title } })
  ).json()
  expect(list.items).toHaveLength(1)
  expect(list.items[0].title).toBe(title)
})

test('陌生申请接收后聊天，拒收、屏蔽及私信举报可操作', async ({ page, browser, baseURL }) => {
  const senderContext = await browser.newContext({ baseURL })
  try {
    await login(page.request, 'demo')
    const published = await publish(page.request, '接收消息申请 ' + randomUUID().slice(0, 8))
    const author = (
      await (
        await page.request.get('/api/discovery/posts', { params: { search: published.title } })
      ).json()
    ).items[0].author
    const senderName = 'dm_' + randomUUID().replaceAll('-', '').slice(0, 12)
    await write(senderContext.request, 'post', '/api/auth/register', {
      username: senderName,
      password: 'Between2026!',
      confirmPassword: 'Between2026!',
      displayName: '申请聊天的朋友',
    })
    const sender = await senderContext.newPage()
    let releaseAuthor!: () => void
    const authorReady = new Promise<void>((resolve) => {
      releaseAuthor = resolve
    })
    await sender.route('**/api/discovery/authors/' + author.key, async (request) => {
      await authorReady
      await request.continue()
    })
    await sender.goto('/messages?author=' + author.key)
    await sender.getByLabel('第一条消息').fill('你好，我也喜欢拍照。')
    await expect(sender.getByRole('button', { name: '发送消息', exact: true })).toBeDisabled()
    releaseAuthor()
    await expect(sender.getByRole('button', { name: '发送消息', exact: true })).toBeEnabled()
    await sender.getByRole('button', { name: '发送消息', exact: true }).click()
    await expect(sender).toHaveURL(/messages[/][0-9]+$/)
    await expect(sender.getByText('等待对方接收后才能继续聊天。')).toBeVisible()
    await page.goto('/messages')
    await page.locator('.conversation-row').filter({ hasText: '申请聊天的朋友' }).click()
    await expect(page.getByText('你好，我也喜欢拍照。', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '接收聊天', exact: true }).click()
    await page.getByLabel('写一条消息').fill('欢迎，周末可以一起拍照。')
    await page.getByRole('button', { name: '发送消息', exact: true }).click()
    await expect(
      page
        .getByRole('region', { name: '聊天内容' })
        .getByText('欢迎，周末可以一起拍照。', { exact: true }),
    ).toBeVisible()
    await sender.reload()
    await sender.getByLabel('写一条消息').fill('请帮我看看这张照片。')
    await sender.getByRole('button', { name: '发送消息', exact: true }).click()
    await page.reload()
    await page
      .getByRole('button', { name: /^举报消息/ })
      .last()
      .click()
    const report = page.getByRole('dialog', { name: '举报这条私信' })
    await report.getByLabel('补充说明').fill('浏览器测试的举报证据')
    await report.getByRole('button', { name: '提交私信举报' }).click()
    await expect(page.getByLabel('私信举报记录')).toContainText('浏览器测试的举报证据')
    await page.getByRole('button', { name: '屏蔽聊天对象' }).click()
    await page
      .getByRole('alertdialog', { name: '屏蔽这位聊天对象？' })
      .getByRole('button', { name: '屏蔽', exact: true })
      .click()
    await expect(page.locator('.message-pane')).toContainText('已屏蔽')
    await sender.reload()
    await expect(sender.getByLabel('写一条消息')).toHaveCount(0)
  } finally {
    await senderContext.close()
  }
})
test('手机入口可达且私信、发现没有横向溢出', async ({ page }, testInfo) => {
  await login(page.request, 'ayu')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/messages')
  await expect(page.getByRole('heading', { name: '私信', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.locator('.app-utilities > summary').click()
  const utilities = page.getByLabel('更多功能入口')
  const discoverLink = utilities.getByRole('link', { name: '发现公开分享', exact: true })
  await expect(discoverLink).toBeVisible()
  await discoverLink.click()
  await expect(page.getByRole('heading', { name: '去发现', exact: true })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('discover-mobile.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})
