import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'

async function write(request: APIRequestContext, method: 'post' | 'put' | 'delete', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response
}
async function login(request: APIRequestContext, username = 'demo') {
  await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' })
}
async function fixture(request: APIRequestContext) {
  const circles = await (await request.get('/api/circles')).json()
  const circle = circles.find((row: { name: string }) => row.name === '周末出逃计划')
  const starts = new Date(Date.now() + 86400000); starts.setUTCSeconds(0, 0)
  const ends = new Date(starts.getTime() + 7200000)
  const title = '待办中心验收活动 ' + randomUUID().slice(0, 8)
  const response = await write(request, 'post', '/api/circles/' + circle.id + '/activities', {
    title, description: '从待办进入详情，明确回应后更新摘要。', startsAt: starts.toISOString(),
    endsAt: ends.toISOString(), location: '一起散步的公园', requestKey: randomUUID(),
  })
  return { circle, activity: await response.json(), title }
}
test.beforeEach(async ({ page }) => { await login(page.request) })

test('真实待办在四种宽度无溢出、可触摸，并完成活动报名闭环', async ({ page }) => {
  const { circle, activity, title } = await fixture(page.request)
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await page.goto('/circle-todos')
  const main = page.locator('.circle-todos')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    const card = main.getByRole('link').filter({ hasText: title })
    await expect(card).toBeVisible()
    const heading = main.getByRole('heading', { name: '圈子待办中心' })
    await expect(heading).toBeVisible()
    const headingBox = await heading.boundingBox()
    expect(headingBox?.width).toBeGreaterThan(160)
    expect(headingBox?.height).toBeLessThan(90)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    for (const target of [main.getByRole('button', { name: '刷新', exact: true }), main.getByLabel('查看范围'), card]) {
      const box = await target.boundingBox(); expect(box?.height).toBeGreaterThanOrEqual(44)
      expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1)
    }
    if (width < 700) {
      const nav = page.getByRole('navigation', { name: '移动导航' })
      await expect(page.locator('.topbar-title')).toContainText('圈子待办中心')
      const buttons = await nav.locator('a,button').evaluateAll(elements => elements.map(element => {
        const rect = element.getBoundingClientRect(); return { x: rect.x, right: rect.right, w: rect.width, h: rect.height }
      }))
      for (const box of buttons) { expect(box.x).toBeGreaterThanOrEqual(0); expect(box.right).toBeLessThanOrEqual(width + 1); expect(box.w).toBeGreaterThanOrEqual(44); expect(box.h).toBeGreaterThanOrEqual(44) }
    }
    const accessibility = await new AxeBuilder({ page }).include('.circle-todos').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    expect(accessibility.violations).toEqual([])
    if (width === 320 || width === 1440) {
      await mkdir('../runtime/circle-todos-validation', { recursive: true })
      await page.screenshot({ path: '../runtime/circle-todos-validation/todos-' + width + '.png', fullPage: true })
    }
  }
  await selectOption(main.getByLabel('查看范围'), String(circle.id))
  await main.getByRole('link').filter({ hasText: title }).click()
  const dialog = page.getByRole('dialog', { name: '这次见面', exact: true })
  await expect(dialog.getByRole('heading', { name: title })).toBeVisible()
  await dialog.getByRole('button', { name: '参加', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '参加', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.goto('/circle-todos')
  await expect(main.getByRole('link').filter({ hasText: title })).toHaveCount(0)
  await write(page.request, 'delete', '/api/circles/' + circle.id + '/activities/' + activity.id + '/response')
  await main.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(main.getByRole('link').filter({ hasText: title })).toBeVisible()
  expect(errors).toEqual([])
})

test('错误可重试，真实空圈子显示空状态，旧筛选响应不能覆盖新范围', async ({ page }) => {
  const { circle, title } = await fixture(page.request)
  const empty = await (await write(page.request, 'post', '/api/circles', { name: '空圈子 ' + randomUUID().slice(0, 6), description: '', coverKey: 'forest' })).json()
  let fail = true
  await page.route('**/api/circle-todos*', async route => {
    if (fail) { await route.fulfill({ status: 503, json: { message: '暂时不可用' } }) }
    else await route.continue()
  })
  await page.goto('/circle-todos')
  const main = page.locator('.circle-todos')
  await expect(main.getByRole('alert')).toContainText('暂时没能加载待办')
  fail = false
  await main.getByRole('button', { name: '重试', exact: true }).click()
  await expect(main.getByRole('link').filter({ hasText: title })).toBeVisible()
  await selectOption(main.getByLabel('查看范围'), String(empty.id))
  await expect(main.getByRole('heading', { name: '暂时没有待办' })).toBeVisible()
  let release!: () => void
  let signal!: () => void
  const started = new Promise<void>(resolve => { signal = resolve })
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/circle-todos?circleId=' + circle.id, async route => {
    signal(); await held
    await route.fulfill({ json: [{ key: 'stale', type: 'ACTIVITY_RESPONSE', circleId: circle.id, circleName: '旧圈子', title: '不该出现的旧响应', description: '', href: '/circles/' + circle.id, dueAt: null }] }).catch(() => {})
  })
  await selectOption(main.getByLabel('查看范围'), String(circle.id))
  await started
  await selectOption(main.getByLabel('查看范围'), String(empty.id))
  await expect(main.getByRole('heading', { name: '暂时没有待办' })).toBeVisible()
  release()
  await expect(main.getByText('不该出现的旧响应')).toHaveCount(0)
})

test('匿名访问跳转登录，普通成员看不到站点反馈事务', async ({ page, browser, baseURL }) => {
  await write(page.request, 'post', '/api/feedback', { category: 'DISPLAY_ISSUE', description: '仅站点管理员可处理', pagePath: '/circle-todos', screenshotDataUrl: null })
  await page.goto('/circle-todos')
  await expect(page.locator('.todo-tag').filter({ hasText: '意见反馈' })).not.toHaveCount(0)
  const context = await browser.newContext({ baseURL })
  try {
    expect((await context.request.get('/api/circle-todos')).status()).toBe(401)
    const peer = await context.newPage()
    // 独立验收生产登录流程，不触发本地 demo 的自动示例登录。
    await peer.route('**/api/auth/config', route => route.fulfill({ json: { demo: false } }))
    await peer.goto('/circle-todos')
    await expect(peer).toHaveURL(/\/login\?redirect=/)
    await login(context.request, 'xiaolin')
    await peer.goto('/circle-todos')
    await expect(peer.getByRole('heading', { name: '圈子待办中心' })).toBeVisible()
    await expect(peer.locator('.todo-tag').filter({ hasText: '意见反馈' })).toHaveCount(0)
    const items = await (await context.request.get('/api/circle-todos')).json()
    expect(items.some((item: { type: string }) => item.type === 'SITE_FEEDBACK')).toBe(false)
  } finally { await context.close() }
})
