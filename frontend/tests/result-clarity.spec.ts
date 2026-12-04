import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { openAccessibility } from './helpers/accessibility'

const username = 'clarity_' + randomUUID().slice(0, 8)
const password = 'Between2026!'
const name = '一二三四'
let circleId: number
let activityId: number

async function write(request: APIRequestContext, method: 'post' | 'patch', path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method]('/api' + path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  const body = await response.text()
  return body ? JSON.parse(body) : undefined
}
async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
}
async function touchTarget(control: Locator) {
  const box = (await control.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
}
async function closeComposer(page: Page) {
  await page.getByRole('dialog', { name: '记一件小事', exact: true }).getByRole('button', { name: /关闭/ }).click()
  await expect(page.getByRole('dialog', { name: '记一件小事', exact: true })).toBeHidden()
}
test.beforeAll(async ({ request, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5211')
  expect((await (await request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(request, 'post', '/auth/register', { username, password, confirmPassword: password, displayName: name, invitation: '' })
  const circle = await write(request, 'post', '/circles', { name: '反馈验收圈子', description: '', coverKey: 'coast' })
  circleId = circle.id
  await write(request, 'post', '/posts', {
    kind: 'NOTE', visibility: 'SELF', circleId: null, title: '', body: '已经留下的文字小事',
    occurredOn: '2020-05-01', timeLabel: '', location: '', linkUrl: '', mediaIds: [],
  })
  const activity = await write(request, 'post', '/circles/' + circleId + '/activities', {
    title: '周末散步', description: '沿着河边走一走', location: '河边',
    startsAt: '2027-01-10T18:00:00+08:00', endsAt: '2027-01-10T20:00:00+08:00',
    registrationDeadline: null, requestKey: randomUUID(),
  })
  activityId = activity.id
})
test.beforeEach(async ({ page }) => {
  await write(page.request, 'post', '/auth/login', { username, password })
})

for (const width of [320, 390, 430, 1440]) {
  test(width + 'px：个人标签空状态、识别字头像与草稿说明', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 })
    await ready(page, '/profile')
    const list = page.getByRole('region', { name: '个人记录列表' })
    await expect(list).toContainText('已经留下的文字小事')
    await expect(list.locator('.empty-state')).toHaveCount(0)
    await expect(page.locator('.profile-identity')).toContainText(name)
    const measurements = await page.locator('.avatar[aria-label="一二三四的头像"]').evaluateAll(nodes => nodes.map(node => ({
      width: node.getBoundingClientRect().width, font: parseFloat(getComputedStyle(node).fontSize), text: node.textContent?.trim(), label: node.getAttribute('aria-label'),
    })))
    expect(measurements.length).toBeGreaterThan(0)
    for (const item of measurements) {
      expect(item.text).toBe('一二')
      expect(item.font).toBeGreaterThanOrEqual((item.width - 4) * 0.35)
    }
    await info.attach('文字头像尺寸', { body: JSON.stringify(measurements), contentType: 'application/json' })
    await page.getByRole('button', { name: '有照片的', exact: true }).click()
    await expect(list.getByRole('heading', { name: '还没有带照片的记录' })).toBeVisible()
    await expect(list).not.toContainText('第一件')
    const photoAction = list.getByRole('button', { name: '写一条图文记录' })
    await touchTarget(photoAction)
    await photoAction.click()
    const composer = page.getByRole('dialog', { name: '记一件小事', exact: true })
    await expect(composer).toContainText('只有你能看到')
    await closeComposer(page)
    await page.getByRole('button', { name: '共同回忆', exact: true }).click()
    await expect(list.getByRole('heading', { name: '还没有共同回忆' })).toBeVisible()
    const memoryAction = list.getByRole('button', { name: '发起共同回忆' })
    await touchTarget(memoryAction)
    await memoryAction.click()
    await expect(composer).toContainText('反馈验收圈子')
    await expect(composer.getByRole('textbox', { name: '从你的视角开始，朋友可以接着补充' })).toBeVisible()
    await composer.locator('summary').filter({ hasText: '更多选项' }).click()
    await expect(composer.getByRole('button', { name: '邀请圈友一起写' })).toHaveAttribute('aria-pressed', 'true')
    await closeComposer(page)
    await page.getByRole('button', { name: '全部小事', exact: true }).click()
    await expect(list).toContainText('已经留下的文字小事')
    await fits(page)
    await ready(page, '/drafts')
    const empty = page.locator('.empty-state').filter({ hasText: '暂时没有草稿' })
    await expect(empty).toContainText('写到一半的内容，可以保存在这里。')
    await expect(page.getByText('还没有没写完的小事')).toHaveCount(0)
    await fits(page)
    if (width === 390) await page.screenshot({ path: info.outputPath('draft-empty.png'), fullPage: true })
  })

  test(width + 'px：取消编辑只关闭表单，活动仍为已发布状态', async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    let mutations = 0
    page.on('request', request => {
      if (request.method() !== 'GET' && new URL(request.url()).pathname.includes('/activities/' + activityId)) mutations++
    })
    await ready(page, '/circles/' + circleId)
    await page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '活动', exact: true }).click()
    await page.getByRole('button', { name: /周末散步/ }).click()
    const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
    await detail.locator('summary').filter({ hasText: '管理活动' }).click()
    await detail.getByRole('button', { name: '编辑活动', exact: true }).click()
    const editor = page.getByRole('dialog', { name: '编辑这次约定', exact: true })
    const cancel = editor.getByRole('button', { name: '取消编辑', exact: true })
    await expect(editor.getByRole('button', { name: '先不约了', exact: true })).toHaveCount(0)
    await touchTarget(cancel)
    await fits(page)
    await cancel.focus()
    await page.keyboard.press('Enter')
    await expect(editor).toBeHidden()
    expect(mutations).toBe(0)
    const activity = await (await page.request.get('/api/circles/' + circleId + '/activities/' + activityId)).json()
    expect(activity.status).toBe('PLANNED')
    expect(activity.title).toBe('周末散步')
  })
}

test('保存成功与列表读取失败分开呈现，刷新只读且失败后可再次刷新', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 1000 })
  await ready(page, '/profile')
  await expect(page.getByRole('region', { name: '个人记录列表' })).toContainText('已经留下的文字小事')
  let saves = 0
  let fail = true
  let circleReads = 0
  page.on('request', request => { if (request.method() === 'PATCH' && new URL(request.url()).pathname === '/api/profile') saves++ })
  await page.route('**/api/circles/page*', route => {
    if (route.request().method() === 'GET') circleReads++
    if (route.request().method() === 'GET' && fail) return route.fulfill({ status: 503, json: { message: '测试：列表暂时不可读' } })
    return route.continue()
  })
  await page.getByRole('button', { name: '编辑资料', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '编辑个人资料', exact: true })
  await editor.getByRole('textbox', { name: /^一句话介绍自己/ }).fill('保存反馈验收')
  await editor.getByRole('button', { name: '保存资料', exact: true }).click()
  await expect(editor).toBeHidden()
  await expect(page.locator('.toast')).toContainText('个人资料更新好了')
  await expect(page.locator('.toast')).toHaveAttribute('role', 'status')
  await expect(page.locator('.toast')).not.toHaveClass(/error/)
  const notice = page.getByRole('region', { name: '列表刷新提示' })
  await expect(notice).toContainText('已保存成功')
  expect(circleReads).toBe(3)
  await expect(notice).toContainText('列表未更新')
  await expect(notice.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('region', { name: '待处理的操作错误' })).toHaveCount(0)
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await touchTarget(notice.getByRole('button', { name: '刷新列表' }))
    await fits(page)
  }
  await notice.getByRole('button', { name: '刷新列表' }).click()
  await expect(notice.getByRole('button', { name: '刷新列表' })).toBeEnabled()
  await expect(notice).toContainText('已保存成功')
  expect(saves).toBe(1)
  await page.setViewportSize({ width: 390, height: 1000 })
  await page.screenshot({ path: info.outputPath('saved-refresh-separate.png'), fullPage: true })
  fail = false
  await notice.getByRole('button', { name: '刷新列表' }).click()
  await expect(notice).toBeHidden()
  expect(saves).toBe(1)
  const user = await (await page.request.get('/api/auth/me')).json()
  expect(user.bio).toBe('保存反馈验收')
})

test('无圈子时共同回忆引导进入圈子，空结果在大字与触摸模式可操作', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 1000 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  const freshUsername = 'empty_' + randomUUID().slice(0, 8)
  await write(page.request, 'post', '/auth/register', { username: freshUsername, password, confirmPassword: password, displayName: '无圈子昵称', invitation: '' })
  await ready(page, '/profile')
  const list = page.getByRole('region', { name: '个人记录列表' })
  await expect(list).toContainText('你还没留下第一件小事')
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.getByRole('checkbox', { name: /高对比/ }).check()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '共同回忆', exact: true }).tap()
  await expect(list).toContainText('还没有共同回忆')
  const action = list.getByRole('button', { name: '去圈子看看' })
  await touchTarget(action)
  await fits(page)
  await action.tap()
  await expect(page).toHaveURL(/\/circles$/)
  await context.close()
})
