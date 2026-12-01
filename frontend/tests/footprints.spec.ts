import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import type { Footprint, FootprintInput, FootprintRoute } from '../src/lib/footprints'
async function write(
  request: APIRequestContext,
  method: 'post' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function login(request: APIRequestContext, username = 'demo') {
  await expect(
    await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' }),
  ).toBeOK()
}
async function circle(request: APIRequestContext) {
  const response = await write(request, 'post', '/api/circles', {
    name: '足迹验收 ' + randomUUID().slice(0, 6),
    description: '',
    coverKey: 'forest',
  })
  await expect(response).toBeOK()
  return (await response.json()).id as number
}
function content(values: Partial<FootprintInput> = {}): FootprintInput {
  return {
    title: '在西湖边散步',
    story: '记得那天下午的风，和路边的桂花。',
    label: '杭州',
    precision: 'CITY',
    latitude: 30.2675,
    longitude: 120.1539,
    occurredOn: '2025-04-12',
    postId: null,
    activityId: null,
    ...values,
  }
}
async function footprint(
  request: APIRequestContext,
  id: number,
  values: Partial<FootprintInput> = {},
) {
  const result = await write(request, 'post', `/api/circles/${id}/footprints`, {
    content: content(values),
    requestKey: randomUUID(),
  })
  await expect(result).toBeOK()
  return (await result.json()) as Footprint
}
async function open(page: Page, id: number) {
  await page.goto(`/circles/${id}?tab=footprints`)
  await expect(page.getByRole('heading', { name: '我们一起，去过的地方' })).toBeVisible()
  await expect(page.locator('.footprint-map svg').first()).toBeVisible()
}
test.beforeEach(async ({ page }) => {
  await login(page.request)
})

test('手动标记可关联记录和聚会，精度落库并回看同地不同日期的故事', async ({ page }) => {
  const id = await circle(page.request)
  const postResponse = await write(page.request, 'post', '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: id,
    title: '我们的杭州日记',
    body: '第一次一起到杭州。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await expect(postResponse).toBeOK()
  const post = await postResponse.json()
  const minute = Math.floor(Date.now() / 60000) * 60000
  const starts = new Date(minute + 86400000).toISOString(),
    ends = new Date(minute + 90000000).toISOString()
  const activityResponse = await write(page.request, 'post', `/api/circles/${id}/activities`, {
    title: '再去西湖见面',
    description: '',
    startsAt: starts,
    endsAt: ends,
    location: '杭州',
    requestKey: randomUUID(),
  })
  await expect(activityResponse).toBeOK()
  await open(page, id)
  await expect(page.getByText('第一站，会是哪里？')).toBeVisible()
  await page.getByRole('button', { name: '标记地点', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '留下一次足迹' })
  await editor.getByLabel('足迹标题', { exact: true }).fill('第一次一起去杭州')
  await editor.getByLabel('先找一座城市').fill('杭州')
  await editor.locator('.footprint-city-results>button').filter({ hasText: 'Hangzhou' }).click()
  await expect(editor.getByLabel('地点名称', { exact: true })).toHaveValue('杭州')
  await expect(editor.getByLabel('纬度', { exact: true })).toHaveValue('30')
  await expect(editor.getByLabel('经度', { exact: true })).toHaveValue('120')
  await editor.getByLabel('发生日期').fill('2025-04-12')
  await editor.getByLabel('这次的故事').fill('记得那天下午，沿着湖走了很久。')
  await editor.getByRole('button', { name: '选择日常或共同回忆', exact: true }).click()
  await editor.getByRole('button', { name: '我们的杭州日记', exact: true }).click()
  await editor.getByRole('button', { name: '选择小活动', exact: true }).click()
  await editor.getByRole('button', { name: '再去西湖见面', exact: true }).click()
  await editor.getByRole('button', { name: '保存足迹', exact: true }).click()
  await expect(editor).not.toBeVisible()
  const rows = (await (await page.request.get(`/api/circles/${id}/footprints`)).json())
    .items as Footprint[]
  expect(rows).toHaveLength(1)
  expect(rows[0]!.latitude).toBe(30)
  expect(rows[0]!.longitude).toBe(120)
  expect(rows[0]!.post?.id).toBe(post.id)
  await expect(page.locator('.footprint-stories')).toContainText('第一次一起去杭州')
  await expect(page.getByRole('button', { name: '查看记录：我们的杭州日记' })).toBeVisible()
  await expect(page.getByRole('button', { name: '查看聚会：再去西湖见面' })).toBeVisible()
  await page.getByRole('button', { name: '再留一次足迹', exact: true }).click()
  await editor.getByLabel('足迹标题', { exact: true }).fill('第二年又来杭州')
  await editor.getByLabel('发生日期').fill('2026-04-12')
  await editor.getByRole('button', { name: '保存足迹', exact: true }).click()
  await expect(editor).not.toBeVisible()
  await expect(page.locator('.footprint-places>button')).toHaveCount(1)
  await expect(page.locator('.footprint-story-list>li')).toHaveCount(2)
  await expect(page.locator('.footprint-story-list>li').first()).toContainText('第二年又来杭州')
  await page.getByRole('button', { name: '查看记录：我们的杭州日记' }).click()
  await expect(page.getByRole('dialog', { name: '把回忆，一起写完整' })).toContainText(
    '第一次一起到杭州。',
  )
})

test('旅行路线可选择足迹并调整先后，编辑后重新加载仍保持顺序', async ({ page }) => {
  const id = await circle(page.request)
  const a = await footprint(page.request, id),
    b = await footprint(page.request, id, {
      title: '去苏州的小巷',
      label: '苏州',
      latitude: 31.3,
      longitude: 120.6,
      occurredOn: '2025-04-13',
    })
  await open(page, id)
  await page.getByRole('button', { name: '旅行路线', exact: true }).click()
  await page.getByRole('button', { name: '整理一次旅行', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '整理一次旅行' })
  await editor.getByLabel('路线名称').fill('江南一起慢慢走')
  await editor.locator('.footprint-route-available>button').filter({ hasText: a.title }).click()
  await editor.locator('.footprint-route-available>button').filter({ hasText: b.title }).click()
  await editor.getByRole('button', { name: '上移第 2 站', exact: true }).click()
  await expect(editor.locator('.footprint-route-editor-list>li').first()).toContainText('苏州')
  await editor.getByRole('button', { name: '保存路线', exact: true }).click()
  await expect(editor).not.toBeVisible()
  await expect(page.locator('.footprint-trip-stops>li').first()).toContainText('苏州')
  await expect(page.locator('.footprint-route-line path')).toHaveCount(1)
  const trips = (await (
    await page.request.get(`/api/circles/${id}/footprints/routes`)
  ).json()) as FootprintRoute[]
  expect(trips[0]!.stops.map((s) => s.id)).toEqual([b.id, a.id])
  await page.getByRole('button', { name: '编辑路线', exact: true }).click()
  const edit = page.getByRole('dialog', { name: '编辑旅行路线' })
  await edit.getByLabel('路线名称').fill('杭州到苏州的两天')
  await edit.getByRole('button', { name: '下移第 1 站', exact: true }).click()
  await edit.getByRole('button', { name: '保存路线', exact: true }).click()
  await expect(edit).not.toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '旅行路线', exact: true }).click()
  await expect(page.locator('.footprint-route-detail')).toContainText('杭州到苏州的两天')
  await expect(page.locator('.footprint-trip-stops>li').first()).toContainText('杭州')
})

test('足迹编辑能切换精度，删除后清理路线并保留关联记录', async ({ page }) => {
  const id = await circle(page.request),
    a = await footprint(page.request, id),
    b = await footprint(page.request, id, { label: '上海', latitude: 31.2, longitude: 121.5 })
  await expect(
    await write(page.request, 'post', `/api/circles/${id}/footprints/routes`, {
      content: { title: '两站旅行', description: '', footprintIds: [a.id, b.id] },
      requestKey: randomUUID(),
    }),
  ).toBeOK()
  await open(page, id)
  await page.locator('.footprint-places>button').filter({ hasText: '杭州' }).click()
  await page
    .locator(`[data-footprint-id="${a.id}"]`)
    .getByRole('button', { name: '编辑足迹', exact: true })
    .click()
  const editor = page.getByRole('dialog', { name: '编辑这次足迹' })
  await editor.getByRole('radio', { name: '区域', exact: true }).check()
  await editor.getByLabel('地点名称', { exact: true }).fill('西湖区')
  await editor.getByLabel('纬度', { exact: true }).fill('30.2675')
  await editor.getByLabel('经度', { exact: true }).fill('120.1539')
  await editor.getByRole('button', { name: '保存足迹修改', exact: true }).click()
  await expect(editor).not.toBeVisible()
  const edited = (
    await (await page.request.get(`/api/circles/${id}/footprints`)).json()
  ).items.find((p: Footprint) => p.id === a.id) as Footprint
  expect(edited.latitude).toBe(30.3)
  expect(edited.longitude).toBe(120.2)
  await page
    .locator(`[data-footprint-id="${a.id}"]`)
    .getByRole('button', { name: '删除足迹', exact: true })
    .click()
  await page
    .getByRole('alertdialog', { name: '删除这次足迹？' })
    .getByRole('button', { name: '删除足迹', exact: true })
    .click()
  await expect(page.locator('.footprint-stats')).toContainText('1 次足迹')
  expect(await (await page.request.get(`/api/circles/${id}/footprints/routes`)).json()).toEqual([])
})

test('地图键盘落点、手机窄屏和基础无障碍可用', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const id = await circle(page.request)
  await footprint(page.request, id)
  await open(page, id)
  await page.locator('.circle-footprints').scrollIntoViewIfNeeded()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true)
  const accessibility = await new AxeBuilder({ page })
    .include('.circle-footprints')
    .withRules(['button-name', 'label', 'aria-valid-attr-value', 'aria-allowed-role'])
    .analyze()
  expect(accessibility.violations).toEqual([])
  await page.getByRole('button', { name: '标记地点', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '留下一次足迹' })
  await editor.locator('.footprint-map>svg').focus()
  await page.keyboard.press('Enter')
  await expect(editor.getByLabel('纬度', { exact: true })).toHaveValue('0')
  await expect(editor.getByLabel('经度', { exact: true })).toHaveValue('0')
  expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
    true,
  )
  await page.screenshot({
    path: '../runtime/footprints-validation-20261126/mobile-editor.png',
    fullPage: true,
  })
  await editor.getByRole('button', { name: '关闭', exact: true }).click()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.screenshot({
    path: '../runtime/footprints-validation-20261126/desktop-map.png',
    fullPage: true,
  })
})

test('圈外访问受限，加载失败能重试并清除旧内容', async ({ page, browser }) => {
  const id = await circle(page.request)
  await footprint(page.request, id)
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:5191' })
  try {
    await login(other.request, 'xiaolin')
    expect((await other.request.get(`/api/circles/${id}/footprints`)).status()).toBe(404)
    expect((await other.request.get(`/api/circles/${id}/footprints/routes`)).status()).toBe(404)
  } finally {
    await other.close()
  }
  await open(page, id)
  await page.route(`**/api/circles/${id}/footprints`, (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ message: '足迹测试暂时无法读取' }),
    }),
  )
  await page.getByRole('button', { name: '刷新足迹地图' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '足迹测试暂时无法读取' })).toBeVisible()
  await expect(page.locator('.footprint-story-list>li')).toHaveCount(0)
  await page.unroute(`**/api/circles/${id}/footprints`)
  await page.getByRole('button', { name: '重新加载足迹', exact: true }).click()
  await expect(page.locator('.footprint-story-list>li')).toHaveCount(1)
})
