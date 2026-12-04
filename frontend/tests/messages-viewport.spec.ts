import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

let conversationId: number
async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { data, headers: { [csrf.headerName]: csrf.token } })
  expect(response).toBeOK()
  return response.json()
}
async function login(request: APIRequestContext) {
  const config = await (await request.get('/api/auth/config')).json()
  expect(config.demo).toBe(true)
  await expect.poll(async () => {
    const csrf = await (await request.get('/api/auth/csrf')).json()
    return (await request.post('/api/auth/login', {
      data: { username: config.username, password: config.password },
      headers: { [csrf.headerName]: csrf.token },
    })).status()
  }, { timeout: 20000, intervals: [500, 1000] }).toBe(200)
}
test.beforeAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL })
  const peerRequest = await playwright.request.newContext({ baseURL })
  try {
  await login(request)
  await write(peerRequest, '/api/auth/login', { username: 'xiaolin', password: 'Between2026!' })
  const peer = await (await peerRequest.get('/api/auth/me')).json()
  const contacts = await (await request.get('/api/messages/contacts')).json()
  expect(contacts.some((item: { id: number }) => item.id === peer.id)).toBe(true)
  const existing = (await (await request.get('/api/messages/conversations')).json()).items.find((item: { peer: { id: number } }) => item.peer.id === peer.id)
  if (existing) {
    const history = await (await request.get('/api/messages/conversations/' + existing.id)).json()
    if (history.nextCursor) { conversationId = existing.id; return }
  }
  const thread = await write(request, '/api/messages/conversations', {
    targetUserId: peer.id, body: '私信布局独立验收', requestKey: randomUUID(),
  })
  conversationId = thread.conversation.id
  for (let index = 0; index < 45; index++) {
    await write(index % 2 ? peerRequest : request, '/api/messages/conversations/' + conversationId + '/messages', {
      body: '滚动检查消息 ' + index + '\n第二行文字，用来检查聊天滚动位置和消息正文。', requestKey: randomUUID(),
    })
  }
  } finally { await request.dispose(); await peerRequest.dispose() }
})
test.beforeEach(async ({ request }) => login(request))
async function open(page: Page) {
  await page.goto('/messages/' + conversationId)
  await expect(page.getByLabel('写一条消息', { exact: true })).toBeVisible()
  await expect(page.locator('.message-line')).toHaveCount(40)
}
async function geometry(page: Page) {
  return page.evaluate(() => {
    const layout = document.querySelector('.message-layout')!.getBoundingClientRect()
    const form = document.querySelector('.message-composer')!.getBoundingClientRect()
    return { height: layout.height, formBottom: form.bottom, pageHeight: document.documentElement.scrollHeight,
      viewport: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth }
  })
}
test('已有聊天互斥空状态，连续向下滚动不增加页面高度', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await expect(page.locator('.message-empty')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '从一句问候开始' })).toHaveCount(0)
  await expect.poll(async () => (await geometry(page)).formBottom).toBeLessThanOrEqual(900)
  const initial = await geometry(page)
  await page.mouse.move(1380, 500)
  for (let index = 0; index < 8; index++) {
    await page.mouse.wheel(0, 500)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  }
  const final = await geometry(page)
  expect(final.pageHeight).toBeLessThanOrEqual(initial.pageHeight + 2)
  expect(final.height).toBeLessThanOrEqual(initial.height + 2)
  await page.screenshot({ path: info.outputPath('chat-desktop.png') })
})
test('四档宽度、矮屏和键盘缩小视口保留输入框，消息历史独立滚动', async ({ page }, info) => {
  await open(page)
  for (const [width, height] of [[320, 700], [390, 844], [430, 700], [1440, 900], [1440, 600], [390, 430]]) {
    await page.setViewportSize({ width: width!, height: height! })
    if (height! >= 600) await page.evaluate(() => window.scrollTo(0, 0))
    await expect.poll(async () => (await geometry(page)).formBottom).toBeLessThanOrEqual(height!)
    await expect(page.locator('.message-empty')).toHaveCount(0)
    const size = await geometry(page)
    expect(size.overflow).toBeLessThanOrEqual(1)
    await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeInViewport()
    const scroll = page.locator('.message-scroll')
    await page.locator('.message-scroll').evaluate(element => { element.scrollTop = 0 })
    await expect(page.getByRole('button', { name: '回到最新消息', exact: true })).toBeVisible()
    await page.getByRole('button', { name: '回到最新消息', exact: true }).click()
    await expect(page.getByRole('button', { name: '回到最新消息', exact: true })).toHaveCount(0)
    expect(await scroll.count()).toBe(1)
    if (width === 390) await page.screenshot({ path: info.outputPath('chat-' + width + '-' + height + '.png') })
  }
  const first = await page.locator('[data-message-id]').first().getAttribute('data-message-id')
  await page.locator('.message-scroll').evaluate(element => { element.scrollTop = 0 })
  await page.getByRole('button', { name: '查看更早消息' }).click()
  await expect(page.locator('.message-line')).toHaveCount(46)
  expect(await page.locator('[data-message-id]').first().getAttribute('data-message-id')).not.toBe(first)
})
test('慢请求、失败重试和无选择状态不会和已有聊天叠加', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/messages/conversations/' + conversationId, async route => {
    await held
    await route.continue()
  })
  await page.goto('/messages/' + conversationId)
  await expect(page.getByText('正在读取聊天…', { exact: true })).toBeVisible()
  await expect(page.locator('.message-empty')).toHaveCount(0)
  release()
  await expect(page.locator('.message-line')).toHaveCount(40)
  await expect(page.locator('.message-empty')).toHaveCount(0)
  await page.unrouteAll()
  await page.goto('/messages')
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.getByRole('heading', { name: '从一句问候开始' })).toBeVisible()
  await expect(page.locator('.message-scroll')).toHaveCount(0)
  await page.route('**/api/messages/conversations/' + conversationId, route => route.fulfill({ status: 503, json: { message: '暂时无法读取聊天' } }))
  await page.goto('/messages/' + conversationId)
  await expect(page.getByRole('button', { name: '重新读取聊天' })).toBeVisible()
  await expect(page.locator('.message-scroll')).toHaveCount(0)
  await page.unrouteAll()
  await page.getByRole('button', { name: '重新读取聊天' }).click()
  await expect(page.locator('.message-line')).toHaveCount(40)
  await expect(page.locator('.message-empty')).toHaveCount(0)
})
async function mockUpdate(page: Page) {
  await page.addInitScript(() => {
    const registration = Object.assign(new EventTarget(), {
      waiting: { postMessage: () => { sessionStorage.setItem('test:update-activated', 'yes') } },
      update: async () => {},
    })
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: Object.assign(new EventTarget(), {
      controller: {}, register: async () => registration, ready: Promise.resolve(registration),
    }) })
  })
}
test('新版提示说明清楚，字体一致且四档宽度不遮挡私信输入', async ({ page }, info) => {
  await mockUpdate(page)
  await open(page)
  const status = page.getByRole('complementary', { name: '写作与应用状态' })
  await expect(status).toContainText('有新版可用')
  await expect(status).toContainText('点击后会先保存未完成内容，再重新打开页面。')
  const update = status.getByRole('button', { name: '更新并刷新', exact: true })
  const input = page.getByLabel('写一条消息', { exact: true })
  await input.fill('刷新前写给朋友的内容')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(update).toBeVisible()
    const metrics = await page.evaluate(() => {
      const panel = document.querySelector('.writing-status')!, action = panel.querySelector('.writing-update-button')!, copy = panel.querySelector('.writing-update-copy')!
      const form = document.querySelector('.message-composer')!
      return { bottom: panel.getBoundingClientRect().bottom, formTop: form.getBoundingClientRect().top,
        font: getComputedStyle(copy).fontFamily, actionFont: getComputedStyle(action).fontFamily,
        size: getComputedStyle(copy).fontSize, actionSize: getComputedStyle(action).fontSize, position: getComputedStyle(panel).position }
    })
    expect(metrics.bottom).toBeLessThanOrEqual(metrics.formTop)
    expect(metrics.font).toBe(metrics.actionFont)
    expect(metrics.size).toBe(metrics.actionSize)
    expect(metrics.position).toBe('static')
    expect((await geometry(page)).overflow).toBeLessThanOrEqual(1)
    await expect.poll(async () => (await geometry(page)).formBottom).toBeLessThanOrEqual(900)
    if (width === 390 || width === 1440) await page.screenshot({ path: info.outputPath('update-' + width + '.png') })
  }
  await update.click()
  expect(await page.evaluate(() => sessionStorage.getItem('test:update-activated'))).toBe('yes')
  await page.reload()
  await expect(input).toHaveValue('刷新前写给朋友的内容')
})
test('私信存储失败或发送结果待确认时不会刷新丢失文字', async ({ page }) => {
  await mockUpdate(page)
  await open(page)
  const input = page.getByLabel('写一条消息', { exact: true })
  await input.fill('存储受限时仍保留这段文字')
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function(key: string, value: string) {
      if (key === 'between:message-drafts:v1') throw new Error('test: storage full')
      setItem.call(this, key, value)
    }
  })
  const status = page.getByRole('complementary', { name: '写作与应用状态' })
  await status.getByRole('button', { name: '更新并刷新', exact: true }).click()
  await expect(status.getByRole('alert')).toContainText('私信文字尚未保存')
  expect(await page.evaluate(() => sessionStorage.getItem('test:update-activated'))).toBeNull()
  await expect(input).toHaveValue('存储受限时仍保留这段文字')
  await page.reload()
  await input.fill('待确认的消息')
  await page.route('**/api/messages/conversations/' + conversationId + '/messages', route => route.abort('connectionfailed'))
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  await expect(page.getByRole('button', { name: '重试原消息', exact: true })).toBeVisible()
  await status.getByRole('button', { name: '更新并刷新', exact: true }).click()
  await expect(status.getByRole('alert')).toContainText('私信发送结果尚未确认')
  expect(await page.evaluate(() => sessionStorage.getItem('test:update-activated'))).toBeNull()
  await expect(input).toHaveValue('待确认的消息')
})
