import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function write(request: APIRequestContext, method: 'post' | 'put' | 'delete', url: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](url, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response
}
async function account(page: Page) {
  const suffix = randomUUID().slice(0, 8), username = 'search_' + suffix
  const response = await write(page.request, 'post', '/api/auth/register', {
    username, password: 'SearchTest2026!', confirmPassword: 'SearchTest2026!', displayName: '搜索作者' + suffix,
  })
  const { user } = await response.json()
  const circle = await (await write(page.request, 'post', '/api/circles', { name: '搜索范围' + suffix, description: '', coverKey: 'coast' })).json()
  return { username, user, circle }
}
async function record(page: Page, circleId: number, kind = 'MEMORY', title = '海风里的Vue故事') {
  return (await write(page.request, 'post', '/api/posts', {
    kind, visibility: 'CIRCLE', circleId, title, body: '很长的前文'.repeat(90) + '海风与Vue，还有<img onerror=alert(1)>只是文本',
    timeLabel: '', location: '', linkUrl: '', mediaIds: [],
  })).json()
}
async function option(page: Page, label: string, name: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('listbox', { name: label, exact: true }).getByRole('option', { name, exact: true }).click()
}

test('连续输入防抖、中文组词、安全高亮、范围与组合筛选', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  const { circle, user } = await account(page)
  const post = await record(page, circle.id)
  await record(page, circle.id, 'NOTE', '普通日常')
  await page.goto('/')
  const search = page.getByRole('region', { name: '记录搜索与筛选' })
  const input = search.getByRole('searchbox')
  await expect(search.locator('.content-search-scope')).toHaveCount(0)
  await expect(page.getByRole('region', { name: '记录列表' })).toHaveAttribute('aria-busy', 'false')
  const requests: string[] = []
  page.on('request', request => { const url = new URL(request.url()); if (url.pathname === '/api/posts' && url.searchParams.has('search')) requests.push(url.searchParams.get('search')!) })
  const clockStart = await page.evaluate(() => Date.now())
  await page.clock.install({ time: clockStart })
  await page.clock.pauseAt(clockStart + 1000)
  await input.fill('海'); await page.clock.runFor(200); await input.fill('海风')
  await page.clock.runFor(349); expect(requests).toEqual([])
  await page.clock.runFor(2)
  await page.clock.resume()
  await expect.poll(() => requests).toEqual(['海风'])
  await expect(search.getByRole('button', { name: '搜索：海风', exact: true })).toBeVisible()
  await expect(page.locator(`[data-post-id="${post.id}"] mark`)).toHaveCount(2)
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
  await input.dispatchEvent('compositionstart'); await input.fill('vue')
  await page.clock.runFor(800); expect(requests).toEqual(['海风'])
  await input.dispatchEvent('compositionend'); await page.clock.runFor(351)
  await page.clock.resume()
  await expect.poll(() => requests).toEqual(['海风', 'vue'])
  await expect(page.locator(`[data-post-id="${post.id}"] mark`)).toHaveCount(2)
  await expect(page.locator('[data-post-id] .post-text img')).toHaveCount(0)
  await search.getByRole('button', { name: /^筛选/ }).click()
  await option(page, '按圈子筛选', circle.name)
  await option(page, '按作者筛选', user.displayName)
  await search.getByLabel('只看共同回忆', { exact: true }).check()
  await expect(search).toContainText('搜索范围：' + circle.name + ' · 共同回忆 · 标题和正文')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await search.getByLabel('只看有照片的内容').check()
  await expect(page.locator('[data-post-id]')).toHaveCount(0)
  await expect(search).toContainText('共同回忆 · 有照片 · 标题和正文')
  await search.getByLabel('只看有照片的内容').uncheck()
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await page.screenshot({ path: '../runtime/search-experience-e2e/search-desktop.png', fullPage: true })
  expect(errors).toEqual([])
})

test('最近词刷新保留、逐条删除、全部清空与账号隔离', async ({ page }) => {
  const first = await account(page); await record(page, first.circle.id)
  await page.goto('/')
  const search = page.getByRole('region', { name: '记录搜索与筛选' }), input = search.getByRole('searchbox')
  await input.fill('海风'); await input.press('Enter')
  await expect(search.getByRole('button', { name: '搜索：海风', exact: true })).toBeVisible()
  await input.fill('vue'); await input.press('Enter')
  await expect(search.getByRole('button', { name: '搜索：vue', exact: true })).toBeVisible()
  await page.reload()
  await expect(search.locator('.content-search-recent')).toHaveCount(0)
  await input.focus()
  await expect(search).toContainText('最近搜索 · 仅本人可见')
  await search.getByRole('button', { name: '搜索：海风', exact: true }).click()
  await expect(input).toHaveValue('海风')
  await expect(input).toBeFocused()
  await expect.poll(async () => (await (await page.request.get('/api/search/recent')).json())[0]).toBe('海风')
  await search.getByRole('button', { name: '删除最近搜索：vue', exact: true }).click()
  await expect(input).toBeFocused()
  await expect(search.getByRole('button', { name: '搜索：vue', exact: true })).toHaveCount(0)
  await write(page.request, 'post', '/api/auth/logout')
  const second = await account(page)
  await page.reload()
  await expect(search.getByRole('button', { name: '搜索：海风', exact: true })).toHaveCount(0)
  expect(await (await page.request.get('/api/search/recent?userId=' + first.user.id)).json()).toEqual([])
  await input.fill('乙的关键词'); await input.press('Enter')
  await expect(search.getByRole('button', { name: '搜索：乙的关键词', exact: true })).toBeVisible()
  await search.getByRole('button', { name: '清空最近搜索', exact: true }).click()
  await expect(search.getByRole('button', { name: '搜索：乙的关键词', exact: true })).toHaveCount(0)
  await write(page.request, 'post', '/api/auth/logout')
  await write(page.request, 'post', '/api/auth/login', { username: first.username, password: 'SearchTest2026!' })
  expect(await (await page.request.get('/api/search/recent?userId=' + second.user.id)).json()).toEqual(['海风'])
})

test('手机范围随分类变化、收藏和共同回忆范围准确、桌面顶部入口自动搜索', async ({ page }) => {
  const { circle } = await account(page); const post = await record(page, circle.id)
  await write(page.request, 'put', '/api/posts/' + post.id + '/bookmark', { active: true })
  await page.setViewportSize({ width: 375, height: 812 }); await page.goto('/')
  const search = page.getByRole('region', { name: '记录搜索与筛选' })
  await page.getByRole('button', { name: '照片', exact: true }).click()
  await expect(search).toContainText('有照片 · 标题和正文')
  await search.getByRole('button', { name: /^筛选/ }).click()
  await search.getByLabel('只看有照片的内容').uncheck()
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await page.goto('/saved')
  await expect(search).toContainText('搜索范围：本人收藏')
  await page.goto('/memories')
  await expect(search).toContainText('共同回忆 · 标题和正文')
  await search.getByRole('searchbox').fill('海风')
  await search.getByRole('searchbox').press('Enter')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  await page.screenshot({ path: '../runtime/search-experience-e2e/search-mobile.png', fullPage: true })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/circles')
  await page.getByLabel('搜索有权限查看的记录').fill('Vue')
  await expect(page).toHaveURL(new URL('/', page.url()).href)
  await expect(search.getByRole('searchbox')).toHaveValue('Vue')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
})
