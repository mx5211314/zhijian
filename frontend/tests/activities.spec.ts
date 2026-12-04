import { approvePending } from './helpers/join-approval'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'

const createdCircleIds: number[] = []

async function write(
  request: APIRequestContext,
  method: 'post' | 'patch' | 'put' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function create(request: APIRequestContext, path: string, data: unknown) {
  const response = await write(request, 'post', path, data)
  await expect(response).toBeOK()
  const body = await response.text()
  return body ? JSON.parse(body) : undefined
}
async function circle(request: APIRequestContext, name: string) {
  const group = await create(request, '/api/circles', {
    name,
    description: '找个时间，一起见见面。',
    coverKey: 'forest',
  })
  createdCircleIds.push(group.id)
  return group
}
function input(title: string, start = '2027-01-10T18:00:00+08:00') {
  return {
    title,
    description: '沿着河边走走，然后一起吃顿饭。',
    location: '老地方 · 河边小馆',
    startsAt: start,
    endsAt: new Date(new Date(start).getTime() + 7200000).toISOString(),
    requestKey: randomUUID(),
  }
}
async function openActivities(page: Page, circleId: number) {
  await page.goto('/circles/' + circleId)
  await page.getByRole('group', { name: '圈子主要内容', exact: true }).getByRole('button', { name: '活动', exact: true }).click()
  await expect(page.getByRole('heading', { name: '总要再见一面', exact: true })).toBeVisible()
}
test.beforeEach(async ({ page, baseURL }) => {
  createdCircleIds.length = 0
  expect(baseURL).toBe(process.env.BETWEEN_ACTIVITY_CLARITY_DIST ? 'http://127.0.0.1:5207' : 'http://127.0.0.1:5174')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await create(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
})
test.afterEach(async ({ page, baseURL }) => {
  // 整套浏览器测试共用内存库；只清除本用例新圈子中的记录，不改变既有五条示例。
  expect(baseURL).toBe(process.env.BETWEEN_ACTIVITY_CLARITY_DIST ? 'http://127.0.0.1:5207' : 'http://127.0.0.1:5174')
  for (const circleId of createdCircleIds) {
    const result = await page.request.get('/api/posts?circleId=' + circleId)
    if (!result.ok()) continue
    const data = await result.json()
    for (const item of data.items) {
      expect(item.circleId).toBe(circleId)
      const removed = await write(page.request, 'delete', '/api/posts/' + item.id)
      await expect(removed).toBeOK()
    }
  }
})

test('圈内活动完整创建编辑、三态报名和撤回，入口、详情与手机无障碍', async ({ page }, testInfo) => {
  const group = await circle(page.request, '周末的老朋友')
  await openActivities(page, group.id)
  await expect(page.getByRole('heading', { name: '下一次见面，从这里开始' })).toBeVisible()
  await page.getByRole('button', { name: '发起活动', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '约一次见面', exact: true })
  await editor.getByRole('textbox', { name: '活动名称', exact: true }).fill('周末一起吃顿饭')
  await editor.getByLabel('开始时间', { exact: true }).fill('2027-01-10T18:00')
  await editor.getByLabel('结束时间', { exact: true }).fill('2027-01-10T20:00')
  await editor.getByLabel(/见面地点/).fill('老地方 · 河边小馆')
  await editor.getByLabel(/想说点什么/).fill('沿着河边走走，然后一起吃顿饭。带上你最近想聊的事。')
  await page.setViewportSize({ width: 390, height: 844 })
  await editor.screenshot({ path: testInfo.outputPath('activity-create-mobile.png') })
  await editor.getByRole('button', { name: '发起活动', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
  await expect(detail.getByRole('heading', { name: '周末一起吃顿饭', exact: true })).toBeVisible()
  await expect(detail).toContainText('北京时间 · UTC+8')
  const options = detail.getByRole('group', { name: '回复参加状态', exact: true })
  await options.getByRole('button', { name: '参加', exact: true }).click()
  await expect(options.getByRole('button', { name: '参加', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(
    detail
      .getByRole('group', { name: '报名名单分类' })
      .getByRole('button', { name: '参加 1', exact: true }),
  ).toBeVisible()
  await expect(detail.getByRole('region', { name: '朋友的报名' }).locator('li')).toHaveCount(1)
  await detail.locator('.activity-management-menu > summary').click()
  await detail.getByRole('button', { name: '编辑活动', exact: true }).click()
  const edit = page.getByRole('dialog', { name: '编辑这次约定', exact: true })
  await expect(edit.getByRole('textbox', { name: '活动名称', exact: true })).toHaveValue(
    '周末一起吃顿饭',
  )
  await edit.getByRole('textbox', { name: '活动名称', exact: true }).fill('周末河边小聚')
  await edit.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(detail.getByRole('heading', { name: '周末河边小聚', exact: true })).toBeVisible()
  await expect(options.getByRole('button', { name: '参加', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await options.getByRole('button', { name: '待定', exact: true }).click()
  await expect(options.getByRole('button', { name: '待定', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await options.getByRole('button', { name: '不参加', exact: true }).click()
  await expect(options.getByRole('button', { name: '不参加', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await detail.getByRole('button', { name: '撤回我的回复', exact: true }).click()
  await expect(detail.getByText('我：还没回复', { exact: true })).toBeVisible()
  await options.getByRole('button', { name: '参加', exact: true }).click()
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await detail.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    )
    for (const button of await options.getByRole('button').all()) {
      expect(
        await button.evaluate((element) => element.getBoundingClientRect().height),
      ).toBeGreaterThanOrEqual(44)
      expect(await button.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      )
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await detail.screenshot({ path: testInfo.outputPath('activity-detail-mobile.png') })
  const detailAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(detailAudit.violations).toEqual([])
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(page.locator('.activity-card-action')).toContainText('我：参加')
  await create(
    page.request,
    '/api/circles/' + group.id + '/activities',
    input('下一次，去山里走走', '2027-02-06T09:00:00+08:00'),
  )
  await page.getByRole('button', { name: '刷新活动', exact: true }).click()
  await expect(page.locator('[data-activity-id]')).toHaveCount(2)
  await expect(page.locator('.toast')).not.toBeVisible()
  await page.setViewportSize({ width: 1280, height: 960 })
  await page
    .locator('.circle-activities')
    .screenshot({ path: testInfo.outputPath('activities-desktop.png') })
  await page.setViewportSize({ width: 320, height: 700 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  for (const button of await page
    .getByRole('group', { name: '活动视图' })
    .getByRole('button')
    .all())
    expect(await button.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    )
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
})

test('取消使用站内确认，归档只读，不会出现原生 confirm', async ({ page }) => {
  const group = await circle(page.request, '临时有变的约定')
  await create(page.request, '/api/circles/' + group.id + '/activities', input('原本约好吃顿饭'))
  let nativeDialogs = 0
  page.on('dialog', async (dialog) => {
    nativeDialogs++
    await dialog.dismiss()
  })
  await openActivities(page, group.id)
  await page.getByRole('button', { name: '原本约好吃顿饭', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
  await detail.locator('.activity-management-menu > summary').click()
  await detail.getByRole('button', { name: '取消活动', exact: true }).click()
  await detail.getByLabel(/取消说明/).fill('临时有事，改天再约。')
  await detail.getByRole('button', { name: '继续取消活动', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', { name: '取消这次约定？' })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: '保留约定', exact: true }).click()
  await expect(detail.getByText('还没开始', { exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '继续取消活动', exact: true }).click()
  await confirmation.getByRole('button', { name: '取消活动', exact: true }).click()
  await expect(detail.getByText('这次约定已取消，报名已关闭。', { exact: true })).toBeVisible()
  await expect(
    detail
      .getByRole('group', { name: '回复参加状态' })
      .getByRole('button', { name: '参加', exact: true }),
  ).toBeDisabled()
  await expect(detail).toContainText('临时有事，改天再约。')
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(
    page
      .getByRole('group', { name: '活动视图' })
      .getByRole('button', { name: '已取消', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  expect(nativeDialogs).toBe(0)
  await create(page.request, '/api/circles/' + group.id + '/archive', {})
  await page.reload()
  await page.getByRole('group', { name: '圈子主要内容', exact: true }).getByRole('button', { name: '活动', exact: true }).click()
  await expect(page.getByText('圈子已归档。约定还在这里，报名和新活动暂时暂停。')).toBeVisible()
  await expect(page.getByRole('button', { name: '发起活动', exact: true })).toHaveCount(0)
})

test('过去活动与提前结束能真正打开预填共同回忆并发布，不覆盖旧记录', async ({ page }, testInfo) => {
  const group = await circle(page.request, '见面之后的故事')
  const old = await create(page.request, '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: group.id,
    title: '原本的故事',
    body: '这段不能被新活动覆盖。',
    occurredOn: '2020-01-01',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await create(
    page.request,
    '/api/circles/' + group.id + '/activities',
    input('那个夜晚的散步', '2024-05-01T23:30:00+08:00'),
  )
  await openActivities(page, group.id)
  await page
    .getByRole('group', { name: '活动视图' })
    .getByRole('button', { name: '已结束', exact: true })
    .click()
  await page.getByRole('button', { name: '那个夜晚的散步', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
  await expect(
    detail.getByRole('heading', { name: '见过的面，值得留一页', exact: true }),
  ).toBeVisible()
  await detail.getByRole('button', { name: '写共同回忆', exact: true }).click()
  const composer = page.getByRole('dialog', { name: '记一件小事', exact: true })
  await expect(composer).toBeVisible()
  await expect(composer.getByLabel('给这件事起个名字', { exact: true })).toHaveValue('那个夜晚的散步')
  await expect(composer.getByLabel('事情发生的日期', { exact: true })).toHaveValue('2024-05-01')
  await expect(composer.getByLabel('地点（自愿填写）', { exact: true })).toHaveValue(
    '老地方 · 河边小馆',
  )
  await expect(composer.getByRole('combobox', { name: '发到哪里', exact: true })).toContainText(group.name)
  await composer
    .getByLabel('从你的视角开始，朋友可以接着补充', { exact: true })
    .fill('我们聊到深夜，路灯把影子拉得很长。')
  await page.setViewportSize({ width: 390, height: 844 })
  await composer.screenshot({ path: testInfo.outputPath('activity-memory-prefill.png') })
  await composer.getByRole('button', { name: '发布记录', exact: true }).click()
  await expect(composer).not.toBeVisible()
  const memories = await (await page.request.get('/api/memories?circleId=' + group.id)).json()
  expect(memories.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        title: '那个夜晚的散步',
        occurredOn: '2024-05-01',
        kind: 'MEMORY',
        circleId: group.id,
      }),
    ]),
  )
  const original = await (await page.request.get('/api/posts/' + old.id)).json()
  expect(original.post.title).toBe('原本的故事')
  expect(original.post.body).toBe('这段不能被新活动覆盖。')
  const now = Date.now() - 10 * 60000
  const ongoing = await create(
    page.request,
    '/api/circles/' + group.id + '/activities',
    input('正在一起喝咖啡', new Date(Math.floor(now / 60000) * 60000).toISOString()),
  )
  await page.getByRole('group', { name: '圈子主要内容', exact: true }).getByRole('button', { name: '活动', exact: true }).click()
  await page
    .getByRole('group', { name: '活动视图' })
    .getByRole('button', { name: '接下来', exact: true })
    .click()
  await page.getByRole('button', { name: '正在一起喝咖啡', exact: true }).click()
  await expect(detail.getByText('正在进行', { exact: true })).toBeVisible()
  await detail.locator('.activity-management-menu > summary').click()
  await detail.getByRole('button', { name: '标记结束', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '这次见面已经结束？' })
    .getByRole('button', { name: '标记结束', exact: true })
    .click()
  await expect(detail.getByRole('button', { name: '写共同回忆', exact: true })).toBeVisible()
  expect(
    (
      await (
        await page.request.get('/api/circles/' + group.id + '/activities/' + ongoing.id)
      ).json()
    ).status,
  ).toBe('COMPLETED')
})

test('分页与参与者失败保留旧页，原游标重试不重复', async ({ page }) => {
  const group = await circle(page.request, '不漏掉任何一次约定')
  for (let index = 0; index < 14; index++)
    await create(
      page.request,
      '/api/circles/' + group.id + '/activities',
      input('第 ' + index + ' 次小聚'),
    )
  await openActivities(page, group.id)
  await expect(page.locator('[data-activity-id]')).toHaveCount(12)
  await page.route(
    '**/activities?*cursor=*',
    (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: '活动下一页暂时没打开' }),
      }),
    // 包含首次读取和两次自动重试，全部失败后再验证手动重试。
    { times: 3 },
  )
  await page.getByRole('button', { name: '查看更多活动', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('活动下一页暂时没打开')
  await expect(page.locator('[data-activity-id]')).toHaveCount(12)
  await page.getByRole('button', { name: '重试加载更多活动', exact: true }).click()
  await expect(page.locator('[data-activity-id]')).toHaveCount(14)
  const ids = await page
    .locator('[data-activity-id]')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('data-activity-id')))
  expect(new Set(ids).size).toBe(14)
  await page.route(
    '**/activities/*/responses?*',
    (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: '朋友名单暂时没打开' }),
      }),
    { times: 3 },
  )
  await page.getByRole('button', { name: '第 0 次小聚', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
  await expect(detail.getByRole('alert')).toContainText('朋友名单暂时没打开')
  await detail.getByRole('button', { name: '重试查看报名名单', exact: true }).click()
  await expect(detail.getByText('还没有人回复，选一个参加状态吧。', { exact: true })).toBeVisible()
})

test('两个账号参加、退圈级联清报名且所有活动接口失效', async ({ page, browser, baseURL }) => {
  const group = await circle(page.request, '只给现在的圈友')
  const activity = await create(
    page.request,
    '/api/circles/' + group.id + '/activities',
    input('小圈子见面'),
  )
  const outsider = await browser.newContext({ baseURL })
  try {
    await create(outsider.request, '/api/auth/login', {
      username: 'xiaolin',
      password: 'Between2026!',
    })
    const who = await (await outsider.request.get('/api/auth/me')).json()
    expect((await outsider.request.get('/api/circles/' + group.id + '/activities')).status()).toBe(
      404,
    )
    expect(
      (
        await outsider.request.get('/api/circles/' + group.id + '/activities/' + activity.id)
      ).status(),
    ).toBe(404)
    const invitation = await create(page.request, '/api/circles/' + group.id + '/invites', {})
    await create(outsider.request, '/api/invitations/' + invitation.token + '/accept', {})
    await approvePending(page.request, outsider.request, group.id)
    const response = await write(
      outsider.request,
      'put',
      '/api/circles/' + group.id + '/activities/' + activity.id + '/response',
      { response: 'GOING' },
    )
    await expect(response).toBeOK()
    await openActivities(page, group.id)
    await page.getByRole('button', { name: '小圈子见面', exact: true }).click()
    const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
    await expect(detail.getByRole('region', { name: '朋友的报名' }).locator('li')).toContainText(
      '小林',
    )
    const memberId = who.user?.id ?? who.id
    const removal = await write(
      page.request,
      'delete',
      '/api/circles/' + group.id + '/members/' + memberId,
      { reason: '测试成员移除后的活动权限' },
    )
    await expect(removal).toBeOK()
    const latest = await (
      await page.request.get('/api/circles/' + group.id + '/activities/' + activity.id)
    ).json()
    expect(latest.goingCount).toBe(0)
    const path = '/api/circles/' + group.id + '/activities/' + activity.id
    for (const suffix of ['', '/responses', '/memory-template'])
      expect((await outsider.request.get(path + suffix)).status()).toBe(404)
    expect(
      (
        await write(outsider.request, 'put', path + '/response', { response: 'TENTATIVE' })
      ).status(),
    ).toBe(404)
  } finally {
    await outsider.close()
  }
})

test('HTTP 域名没有 randomUUID 仍能发起活动，提交失败可原键重试', async ({ page }) => {
  const group = await circle(page.request, '域名下也能约')
  await page.addInitScript(() => {
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  })
  await openActivities(page, group.id)
  await page.getByRole('button', { name: '发起活动', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '约一次见面', exact: true })
  await editor.getByRole('textbox', { name: '活动名称', exact: true }).fill('周末继续见面')
  await page.route(
    '**/api/circles/' + group.id + '/activities',
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      const response = await route.fetch()
      expect(response.ok()).toBe(true)
      await route.abort('connectionfailed')
    },
    { times: 1 },
  )
  await editor.getByRole('button', { name: '发起活动', exact: true }).click()
  await expect(editor.getByRole('alert')).toContainText('提交结果还没确认')
  await editor.getByRole('button', { name: '重试原提交', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '这次见面' })).toBeVisible()
  const list = await (await page.request.get('/api/circles/' + group.id + '/activities')).json()
  expect(list.items).toHaveLength(1)
  expect(list.items[0].title).toBe('周末继续见面')
})
