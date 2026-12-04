import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response.json()
}
async function account(page: Page) {
  const suffix = randomUUID().slice(0, 8)
  await write(page.request, '/api/auth/register', {
    username: 'sort_' + suffix, password: 'SortingTest2026!', confirmPassword: 'SortingTest2026!', displayName: '排序作者',
  })
  return write(page.request, '/api/circles', { name: '排序圈子' + suffix, description: '', coverKey: 'coast' })
}
async function record(page: Page, circleId: number, title: string, occurredOn?: string, kind = 'MEMORY', mediaIds: string[] = []) {
  return write(page.request, '/api/posts', {
    kind, visibility: 'CIRCLE', circleId, title, body: '记录排序浏览器验收', occurredOn,
    timeLabel: '', location: '', linkUrl: '', mediaIds,
  })
}
async function sort(page: Page, label: string, value: string) {
  const response = page.waitForResponse(r => {
    const url = new URL(r.url())
    return url.pathname === '/api/posts' && url.searchParams.get('sort') === value && !url.searchParams.has('cursor') && r.ok()
  })
  await page.getByRole('combobox', { name: '记录排序', exact: true }).click()
  await page.getByRole('listbox', { name: '记录排序', exact: true }).getByText(label, { exact: true }).click()
  await response
}
const titles = (page: Page) => page.locator('[data-post-id] .post-title')
async function participate(page: Page, checked: boolean) {
  const checkbox = page.getByRole('checkbox', { name: '我参与过的共同回忆', exact: true })
  if (new URL(page.url()).pathname.startsWith('/circles/')) await expect(checkbox).toBeVisible()
  else if (!await checkbox.isVisible())
    await page.getByRole('region', { name: '记录搜索与筛选' }).getByRole('button', { name: /^筛选/ }).click()
  const response = page.waitForResponse(r => {
    const url = new URL(r.url())
    return url.pathname === '/api/posts' && (url.searchParams.get('sort') === 'participated') === checked && !url.searchParams.has('cursor') && r.ok()
  })
  await checkbox.setChecked(checked)
  await response
}

test('首页四种排序与参与筛选、共同回忆和圈子入口使用服务端实际顺序', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  const circle = await account(page)
  const first = await record(page, circle.id, '发生较近的回忆', '2024-08-16')
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const upload = await page.request.post('/api/media', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: { file: { name: 'coast.jpg', mimeType: 'image/jpeg', buffer: await readFile('public/images/coast.jpg') } },
  })
  await expect(upload).toBeOK()
  const photo = await upload.json()
  await record(page, circle.id, '有照片的旧回忆', '2020-01-01', 'MEMORY', [photo.id])
  await record(page, circle.id, '没有日期的小事', undefined, 'NOTE')
  await write(page.request, '/api/posts/' + first.id + '/comments', { body: '刚刚的互动' })
  await page.goto('/')
  await expect(titles(page)).toHaveText(['没有日期的小事', '有照片的旧回忆', '发生较近的回忆'])
  await sort(page, '事情发生时间', 'occurred')
  await expect(titles(page)).toHaveText(['发生较近的回忆', '有照片的旧回忆', '没有日期的小事'])
  await sort(page, '最近互动', 'recentInteraction')
  await expect(titles(page)).toHaveText(['发生较近的回忆', '没有日期的小事', '有照片的旧回忆'])
  await sort(page, '有照片优先', 'photosFirst')
  await expect(titles(page)).toHaveText(['有照片的旧回忆', '没有日期的小事', '发生较近的回忆'])
  await participate(page, true)
  await expect(titles(page)).toHaveText(['有照片的旧回忆', '发生较近的回忆'])
  await expect(page.getByRole('combobox', { name: '记录排序', exact: true })).toHaveCount(0)
  await participate(page, false)
  await expect(page.getByRole('combobox', { name: '记录排序', exact: true })).toContainText('有照片优先')
  await sort(page, '最新发布', 'newest')
  await expect(titles(page)).toHaveCount(3)
  await page.goto('/memories')
  await sort(page, '事情发生时间', 'occurred')
  await expect(titles(page)).toHaveText(['发生较近的回忆', '有照片的旧回忆'])
  await page.goto('/circles/' + circle.id)
  await expect(titles(page)).toHaveCount(3)
  await sort(page, '有照片优先', 'photosFirst')
  await expect(titles(page)).toHaveText(['有照片的旧回忆', '没有日期的小事', '发生较近的回忆'])
  await page.goto('/circles/' + circle.id + '?tab=memories')
  await sort(page, '事情发生时间', 'occurred')
  await expect(titles(page)).toHaveText(['发生较近的回忆', '有照片的旧回忆'])
  await page.screenshot({ path: '../runtime/record-sorting-validation-20261127/e2e/desktop.png', fullPage: true })
  expect(errors).toEqual([])
})

test('手机排序菜单不越界，参与为空时可返回全部记录', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const circle = await account(page)
  await record(page, circle.id, '只有普通记录', undefined, 'NOTE')
  await page.goto('/')
  await expect(titles(page)).toHaveCount(1)
  await page.getByRole('combobox', { name: '记录排序', exact: true }).click()
  const list = page.getByRole('listbox', { name: '记录排序', exact: true })
  await expect(list.getByRole('option')).toHaveCount(4)
  const bounds = await list.boundingBox()
  expect(bounds).toBeTruthy()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375)
  expect(bounds!.y).toBeGreaterThanOrEqual(0)
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(812)
  await page.screenshot({ path: '../runtime/record-sorting-validation-20261127/e2e/mobile-menu.png', fullPage: true })
  await page.keyboard.press('Escape')
  await participate(page, true)
  await expect(page.getByText('还没有你参与过的共同回忆', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '查看全部记录', exact: true }).click()
  await expect(titles(page)).toHaveText(['只有普通记录'])
  await page.goto('/circles/' + circle.id)
  await participate(page, true)
  await expect(page.getByText('还没有你参与过的共同回忆', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '查看全部记录', exact: true }).click()
  await expect(titles(page)).toHaveText(['只有普通记录'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
})

test('圈子分页回传复合游标且切换排序从首页重新加载', async ({ page }) => {
  const circle = await account(page)
  for (let i = 0; i < 15; i++) await record(page, circle.id, '跨页回忆' + i, i < 8 ? '2020-01-01' : undefined)
  await page.goto('/circles/' + circle.id)
  await expect(titles(page)).toHaveCount(12)
  const firstResponse = await page.request.get('/api/posts', { params: { circleId: circle.id, sort: 'occurred' } })
  await expect(firstResponse).toBeOK()
  const first = await firstResponse.json()
  await sort(page, '事情发生时间', 'occurred')
  await expect(titles(page)).toHaveCount(12)
  const request = page.waitForRequest(r => { const u = new URL(r.url()); return u.pathname === '/api/posts' && u.searchParams.has('sortCursor') })
  await page.getByRole('button', { name: '再往前翻翻', exact: true }).click()
  const url = new URL((await request).url())
  expect(url.searchParams.get('sortCursor')).toBe(first.nextSortCursor)
  expect(url.searchParams.get('cursor')).toBe(String(first.nextCursor))
  await expect(titles(page)).toHaveCount(15)
  const ids = await page.locator('[data-post-id]').evaluateAll(elements => elements.map(e => e.getAttribute('data-post-id')))
  expect(new Set(ids).size).toBe(15)
  await sort(page, '有照片优先', 'photosFirst')
  await expect(titles(page)).toHaveCount(12)
})
