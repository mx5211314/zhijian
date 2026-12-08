import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

async function write(request: APIRequestContext, path: string, data: unknown) {
  if (path === '/api/posts') data = { timeLabel: '', location: '', linkUrl: '', ...(data as object) }
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { headers: { [csrf.headerName]: csrf.token }, data })
  await expect(response).toBeOK()
  return response.json()
}
async function upload(request: APIRequestContext) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post('/api/media', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: { file: { name: 'memory.jpg', mimeType: 'image/jpeg', buffer: readFileSync(resolve('public/images/coast.jpg')) } },
  })
  await expect(response).toBeOK(); return (await response.json()).id as string
}
async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}
async function scrollToPost(page: Page, id: number) {
  await page.locator('[data-post-id="' + id + '"]').evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await page.waitForTimeout(160)
  return page.evaluate(() => scrollY)
}
test.beforeEach(async ({ page }) => {
  const tag = randomUUID().slice(0, 8)
  await write(page.request, '/api/auth/register', { username: 'browse_' + tag, displayName: '浏览记忆测试', password: 'Browsing2026!', confirmPassword: 'Browsing2026!' })
})

test('时间轴恢复筛选、多页与原内容位置，刷新和浏览器返回均有效', async ({ page }) => {
  const circle = await write(page.request, '/api/circles', { name: '浏览位置测试', coverKey: 'coast', description: '' })
  let target = 0
  for (let index = 0; index < 15; index++) {
    const post = await write(page.request, '/api/posts', { kind: 'MEMORY', visibility: 'CIRCLE', circleId: circle.id, title: '浏览记忆 ' + index, body: '记住翻到的这一页。'.repeat(12), occurredOn: '2020-08-16', mediaIds: [] })
    if (index === 1) target = post.id
  }
  await page.goto('/memories/timeline')
  await choose(page, '圈子', circle.name)
  await page.getByLabel('搜索回忆', { exact: true }).fill('浏览记忆')
  await page.getByRole('button', { name: '搜索这些回忆', exact: true }).click()
  await expect(page.locator('[data-post-id]')).toHaveCount(12)
  await page.getByRole('button', { name: '继续回看更早的故事', exact: true }).click()
  await expect(page.locator('[data-post-id]')).toHaveCount(15)
  const original = await scrollToPost(page, target)
  expect(original).toBeGreaterThan(1000)
  await page.locator('a[href="/circles"]').first().evaluate((element: HTMLAnchorElement) => element.click())
  await expect(page).toHaveURL(/\/circles$/)
  await page.goBack()
  await expect(page.getByLabel('搜索回忆', { exact: true })).toHaveValue('浏览记忆')
  await expect(page.locator('[data-post-id]')).toHaveCount(15)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(original - 50)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(original + 50)
  await page.reload()
  await expect(page.locator('[data-post-id]')).toHaveCount(15)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(original - 50)
})

test('那年今天详情标记实际来源日期，关闭后不串到其他故事', async ({ page }) => {
  const day = (await (await page.request.get('/api/memories')).json()).today as string
  const date = String(Number(day.slice(0, 4)) - 1) + day.slice(4)
  const post = await write(page.request, '/api/posts', { kind: 'MEMORY', visibility: 'SELF', title: '去年的今天', body: '来源日期与事情发生日期分别保留。', occurredOn: date, mediaIds: [] })
  await page.goto('/memories/timeline')
  await page.getByRole('button', { name: '那年今天', exact: true }).click()
  await page.getByRole('button', { name: post.title, exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整', exact: true })
  await expect(detail.getByTestId('story-origin')).toHaveText('来自那年今天 · ' + day)
  await expect(detail).toContainText(date.slice(0, 4))
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByRole('button', { name: '时间轴', exact: true }).click()
  await page.getByRole('button', { name: post.title, exact: true }).click()
  await expect(detail.getByTestId('story-origin')).toHaveCount(0)
})

test('相册返回定位主图与补充图，并保留相册筛选和阅读滚动', async ({ page }) => {
  const circle = await write(page.request, '/api/circles', { name: '相册定位测试', coverKey: 'coast', description: '' })
  const mainPhoto = await upload(page.request), extraPhoto = await upload(page.request)
  const post = await write(page.request, '/api/posts', { kind: 'MEMORY', visibility: 'CIRCLE', circleId: circle.id, title: '海边的相片', body: '很长的一段海边故事。'.repeat(250), occurredOn: '2018-08-16', mediaIds: [mainPhoto] })
  const added = await write(page.request, '/api/posts/' + post.id + '/contributions', { body: '朋友补充的海边视角。'.repeat(30), mediaIds: [extraPhoto] })
  await page.goto('/circles/' + circle.id + '?tab=photos')
  await selectOption(page.getByLabel('相册时间范围', { exact: true }), 'month')
  await page.getByLabel('事情发生月份', { exact: true }).fill('2018-08')
  await page.getByLabel('搜索相册故事', { exact: true }).fill('海边')
  await page.getByRole('button', { name: '查找故事照片', exact: true }).click()
  await expect(page.locator('[data-photo-id]')).toHaveCount(2)
  for (const id of [extraPhoto, mainPhoto]) {
    await page.locator('[data-photo-id="' + id + '"]').click()
    const viewer = page.getByRole('dialog', { name: '照片大图', exact: true })
    await expect(viewer.getByRole('button', { name: '回到故事', exact: true })).toBeEnabled()
    await viewer.getByRole('button', { name: '回到故事', exact: true }).click()
    const detail = page.getByRole('dialog', { name: '把回忆，一起写完整', exact: true })
    const photo = detail.locator('[data-story-photo-id="' + id + '"]')
    await expect(photo).toBeFocused()
    const section = detail.locator(id === mainPhoto ? '#story-post' : '#story-contribution-' + added.contributions.at(-1).id)
    await expect(section).toHaveClass(/interaction-highlight/)
    await expect.poll(() => photo.evaluate(element => { const bounds = element.getBoundingClientRect(); const container = element.closest('[data-testid=post-detail-scroll]')!.getBoundingClientRect(); return bounds.bottom > container.top && bounds.top < container.bottom })).toBe(true)
    await detail.getByRole('button', { name: '关闭', exact: true }).click()
  }
  await expect(page.getByLabel('事情发生月份', { exact: true })).toHaveValue('2018-08')
  await page.getByRole('button', { name: '日常', exact: true }).click()
  await page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true }).click()
  await expect(page.getByLabel('搜索相册故事', { exact: true })).toHaveValue('海边')
  await expect(page.getByLabel('事情发生月份', { exact: true })).toHaveValue('2018-08')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('故事关闭重开恢复详情内部位置，退出清除浏览记忆', async ({ page }) => {
  const post = await write(page.request, '/api/posts', { kind: 'MEMORY', visibility: 'SELF', title: '长故事阅读位置', body: '长故事阅读位置。'.repeat(300), mediaIds: [] })
  await page.goto('/memories/timeline')
  await page.getByRole('button', { name: /^日期待补(?: \d+)?$/ }).click()
  const open = () => page.getByRole('button', { name: post.title, exact: true }).click()
  await open()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整', exact: true })
  const scroll = detail.getByTestId('post-detail-scroll')
  await expect(scroll.locator('#story-post')).toBeVisible()
  await expect(scroll.locator('#story-post-text')).toHaveText(post.body)
  await expect.poll(() => page.evaluate(id => JSON.parse(sessionStorage.getItem('between:browsing:v1') ?? '{}').entries?.['story:' + id] != null, post.id)).toBe(true)
  await scroll.evaluate(element => { element.scrollTop = element.scrollHeight })
  await page.waitForTimeout(160)
  const top = await scroll.evaluate(element => element.scrollTop)
  expect(top).toBeGreaterThan(0)
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await open()
  await expect(detail.getByRole('button', { name: /^(展开|收起)正文$/ })).toHaveCount(0)
  await expect(scroll.locator('#story-post-text')).toHaveText(post.body)
  await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(top)
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  expect(await page.evaluate(() => sessionStorage.getItem('between:browsing:v1'))).toBeTruthy()
  await page.goto('/profile')
  await page.getByRole('button', { name: /退出登录/ }).click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('between:browsing:v1'))).toBeNull()
})
