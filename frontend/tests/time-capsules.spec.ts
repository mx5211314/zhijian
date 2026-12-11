import { test, expect, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { capsuleTomorrow, type Capsule, type CapsuleInput, type CapsuleNotice } from '../src/lib/capsules'

async function write(request: APIRequestContext, method: 'post' | 'put' | 'delete', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function login(request: APIRequestContext, username = 'demo') {
  await expect(await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' })).toBeOK()
}
async function friend(browser: Browser, username = 'xiaolin') {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL })
  await login(context.request, username)
  return context
}
async function fixture(request: APIRequestContext) {
  const circles: { id: number; name: string }[] = await (await request.get('/api/circles')).json()
  const circle = circles.find(item => item.name === '周末出逃计划')!
  expect(circle).toBeTruthy()
  const people = await (await request.get('/api/circles/' + circle.id + '/members')).json()
  const person = people.find((p: { user: { username: string } }) => p.user.username === 'xiaolin').user as { id: number; displayName: string }
  return { circleId: circle.id, person }
}
async function fill(editor: Locator, title: string, body: string) {
  await editor.getByLabel('胶囊标题', { exact: false }).fill(title)
  await editor.getByLabel('想对未来说的话', { exact: false }).fill(body)
  await editor.getByRole('checkbox', { name: /我知道封存后无法修改/ }).check()
}
async function create(editor: Locator, page: Page) {
  const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/capsules' && r.request().method() === 'POST')
  await editor.getByRole('button', { name: '确认封存', exact: true }).click()
  const result = await response
  expect(result.ok()).toBe(true)
  return await result.json() as Capsule
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  const modal = page.getByRole('dialog').last()
  if (await modal.count()) {
    const bounds = await modal.boundingBox()
    expect(bounds).toBeTruthy()
    expect(bounds!.x).toBeGreaterThanOrEqual(-1)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  }
}

test.beforeEach(async ({ page, baseURL: current }) => {
  expect(['http://127.0.0.1:5193', 'http://127.0.0.1:5217']).toContain(current)
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await login(page.request)
})

test('个人空间创建本人胶囊，正文和原照片地址封存后均不可读取', async ({ page, browser }, info) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/profile')
  await page.locator('.profile-shortcuts-details > summary').click()
  await page.getByRole('link', { name: /时间胶囊/ }).click()
  await expect(page.getByRole('heading', { name: '时间胶囊', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '创建胶囊', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '写给未来的某一天' })
  const title = '未来的自己 · ' + randomUUID().slice(0, 8), body = '今天沿着海岸走了很远，希望未来还能记得这阵海风。'
  await fill(editor, title, body)
  await editor.getByRole('button', { name: /选择胶囊开启日期/ }).click()
  await expect(editor.locator('[data-date="' + capsuleTomorrow() + '"]')).toBeEnabled()
  await editor.locator('[data-date="' + capsuleTomorrow() + '"]').click()
  await editor.getByLabel('添加胶囊照片').setInputFiles(resolve('public/images/coast.jpg'))
  const photo = editor.getByAltText('待封存照片 1')
  await expect(photo).toBeVisible()
  const mediaUrl = (await photo.getAttribute('src'))!
  await expect(await page.request.get(mediaUrl)).toBeOK()
  const capsule = await create(editor, page)
  expect(capsule.entries).toEqual([])
  expect(Date.parse(capsule.opensAt)).toBe(Date.parse(capsule.opensOn + 'T00:00:00+08:00'))
  const detail = page.getByRole('dialog', { name: '等待未来的那一天' })
  await expect(detail.getByText('心意已封好，时间会替你保管')).toBeVisible()
  await expect(detail.getByText(body, { exact: true })).toHaveCount(0)
  await expect(detail.locator('.capsule-photos img')).toHaveCount(0)
  expect((await page.request.get(mediaUrl)).status()).toBe(404)
  const response = await page.request.get('/api/capsules/' + capsule.id)
  expect(response.headers()['cache-control']).toBe('no-store')
  expect(await response.text()).not.toContain(body)
  const other = await friend(browser)
  try { expect((await other.request.get('/api/capsules/' + capsule.id)).status()).toBe(404) } finally { await other.close() }
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await page.screenshot({ path: info.outputPath('capsules-desktop.png'), fullPage: true })
  await noOverflow(page)
  expect(errors).toEqual([])
})

test('圈内共同胶囊通过通知跳转，圈友只能封存一次自己的内容', async ({ page, browser }) => {
  const { circleId, person } = await fixture(page.request)
  const other = await friend(browser)
  try {
    await page.goto('/circles/' + circleId)
    await page.locator('.circle-tools-menu > summary').click()
    await page.getByRole('link', { name: '时间胶囊', exact: true }).click()
    await page.getByRole('button', { name: '创建胶囊', exact: true }).click()
    const editor = page.getByRole('dialog', { name: '写给未来的某一天' })
    await expect(editor.getByRole('button', { name: '一起封存', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await editor.getByRole('checkbox', { name: person.displayName, exact: true }).check()
    const title = '约好一起打开 · ' + randomUUID().slice(0, 8)
    await fill(editor, title, '创建者今天写给大家的一段话')
    const capsule = await create(editor, page)
    const friendPage = await other.newPage()
    await friendPage.goto('/notifications?tab=capsules')
    await friendPage.locator('.capsule-notice-item').filter({ hasText: title }).click()
    const detail = friendPage.getByRole('dialog', { name: '等待未来的那一天' })
    await expect(detail.getByRole('heading', { name: title, exact: true })).toBeVisible()
    const notices: CapsuleNotice[] = await (await other.request.get('/api/capsules/notices')).json()
    expect(notices.find(item => item.capsuleId === capsule.id)?.read).toBe(true)
    await detail.getByRole('button', { name: '放入我的那一份', exact: true }).click()
    const own = friendPage.getByRole('dialog', { name: '放入我的那一份' })
    await own.getByLabel('想对未来说的话', { exact: false }).fill('这是小林的那一份，先不告诉别人。')
    await own.getByRole('checkbox', { name: /我知道封存后无法修改/ }).check()
    await own.getByRole('button', { name: '确认封存', exact: true }).click()
    await expect(own).not.toBeVisible()
    await expect(detail.getByText('2 份已封存')).toBeVisible()
    await expect(detail.getByRole('button', { name: '放入我的那一份', exact: true })).toHaveCount(0)
    expect((await write(other.request, 'post', '/api/capsules/' + capsule.id + '/entries', { body: '覆盖旧内容', mediaIds: [], requestKey: randomUUID() })).status()).toBe(409)
    await page.getByRole('dialog', { name: '等待未来的那一天' }).getByRole('button', { name: '刷新胶囊', exact: true }).click()
    await expect(page.getByText('2 份已封存', { exact: true })).toBeVisible()
    const unselected = await friend(browser, 'ayu')
    try { expect((await unselected.request.get('/api/capsules/' + capsule.id)).status()).toBe(404) } finally { await unselected.close() }
    expect((await (await page.request.get('/api/capsules/' + capsule.id)).json()).entries).toEqual([])
  } finally { await other.close() }
})

test('送给圈友只能等待收取，手机编辑器和通知页面没有横向溢出', async ({ page, browser }, info) => {
  const { circleId, person } = await fixture(page.request)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/capsules?circle=' + circleId)
  await noOverflow(page)
  await page.getByRole('button', { name: '创建胶囊', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '写给未来的某一天' })
  await editor.getByRole('button', { name: '送给圈友', exact: true }).click()
  await editor.getByRole('checkbox', { name: person.displayName, exact: true }).check()
  const title = '送给朋友的约定 · ' + randomUUID().slice(0, 8)
  await fill(editor, title, '留给朋友的一句话')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('capsules-mobile-editor.png'), fullPage: true })
  const capsule = await create(editor, page)
  const other = await friend(browser)
  try {
    const result: Capsule = await (await other.request.get('/api/capsules/' + capsule.id)).json()
    expect(result.canContribute).toBe(false)
    expect(result.entries).toEqual([])
    expect((await write(other.request, 'post', '/api/capsules/' + capsule.id + '/entries', { body: '不能加入', mediaIds: [], requestKey: randomUUID() })).status()).toBe(403)
  } finally { await other.close() }
  await page.getByRole('dialog', { name: '等待未来的那一天' }).getByRole('button', { name: '关闭', exact: true }).click()
  await page.goto('/notifications?tab=capsules')
  await expect(page.getByRole('heading', { name: '通知中心', exact: true })).toBeVisible()
  await noOverflow(page)
})

test('已处理但响应中断时重试同一个请求，列表只产生一份胶囊', async ({ page }) => {
  await page.goto('/capsules')
  await page.getByRole('button', { name: '创建胶囊', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '写给未来的某一天' })
  const title = '一次封存 · ' + randomUUID().slice(0, 8)
  await fill(editor, title, '连接断了也不要封两遍。')
  const bodies: CapsuleInput[] = []
  await page.route('**/api/capsules', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    bodies.push(route.request().postDataJSON())
    if (bodies.length !== 1) return route.continue()
    const result = await route.fetch()
    expect(result.ok()).toBe(true)
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: '模拟响应中断' }) })
  })
  await editor.getByRole('button', { name: '确认封存', exact: true }).click()
  await expect(editor.getByRole('alert')).toContainText('还没能确认封存结果')
  await expect(editor.getByLabel('想对未来说的话', { exact: false })).toBeDisabled()
  await editor.getByRole('button', { name: '重试确认封存', exact: true }).click()
  await expect(editor).not.toBeVisible()
  expect(bodies).toHaveLength(2)
  expect(bodies[1]).toEqual(bodies[0])
  const list: { items: Capsule[] } = await (await page.request.get('/api/capsules')).json()
  expect(list.items.filter(item => item.title === title)).toHaveLength(1)
})

test('到期响应夹具展示原始封存时间和照片大图，权限失效后清空内容', async ({ page }) => {
  // 到期判断和媒体权限由 H2 / MySQL 集成测试验证；本用例只验证到期页面的渲染与清理。
  const author = { id: 1, username: 'demo', displayName: '阿寻', avatarColor: 'sage', bio: '' }
  const other = { id: 2, username: 'xiaolin', displayName: '小林', avatarColor: 'peach', bio: '' }
  const opened = {
    id: 900000001, circleId: 1, circleName: '周末出逃计划', mode: 'GROUP', title: '过去留给今天的两封信', creator: author,
    opensOn: '2026-11-26', opensAt: '2026-11-25T16:00:00Z', createdAt: '2026-10-01T02:00:00Z',
    opened: true, canContribute: false, mySealed: true, sealedCount: 2,
    participants: [author, other].map(user => ({ user, active: true, sealed: true, canWrite: true })),
    entries: [
      { id: 900000002, author, body: '那天的海风，今天终于能和你一起回看。', sealedAt: '2026-10-01T02:30:00Z', images: [{ id: 'opened-ui-photo', url: '/images/coast.jpg', width: 1200, height: 800 }] },
      { id: 900000003, author: other, body: '我也留下了自己眼中的那一天。', sealedAt: '2026-10-02T03:40:00Z', images: [] },
    ],
  }
  let readable = true
  await page.route('**/api/capsules/900000001', route => route.fulfill({
    status: readable ? 200 : 404, contentType: 'application/json',
    body: JSON.stringify(readable ? opened : { code: 'NOT_FOUND', message: '胶囊已不可读取' }),
  }))
  await page.goto('/capsules?capsule=' + opened.id)
  const detail = page.getByRole('dialog', { name: '来自过去的心意' })
  await expect(detail.getByRole('heading', { name: opened.title, exact: true })).toBeVisible()
  for (const entry of opened.entries) await expect(detail.getByText(entry.body, { exact: true })).toBeVisible()
  await expect(detail.getByText('封存于 2026年10月1日 10:30', { exact: true })).toBeVisible()
  await expect(detail.getByText('封存于 2026年10月2日 11:40', { exact: true })).toBeVisible()
  await expect(detail.getByRole('button', { name: '放入我的那一份', exact: true })).toHaveCount(0)
  await detail.getByRole('button', { name: '查看 阿寻 的照片 1', exact: true }).click()
  const photo = page.getByRole('dialog', { name: '胶囊里的照片', exact: true })
  await expect(photo.getByAltText('当初封存的照片大图')).toBeVisible()
  await expect.poll(() => photo.locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await photo.getByRole('button', { name: '关闭', exact: true }).click()
  readable = false
  await detail.getByRole('button', { name: '刷新胶囊', exact: true }).click()
  const unavailable = page.getByRole('dialog', { name: '等待未来的那一天' })
  await expect(unavailable.getByRole('alert')).toContainText('胶囊已不可读取')
  await expect(unavailable.locator('.capsule-letter')).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: '胶囊里的照片', exact: true })).toHaveCount(0)
})
