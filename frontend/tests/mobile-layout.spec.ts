import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test.beforeEach(async ({ page, baseURL }) => {
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  await expect(
    await page.request.post('/api/auth/login', {
      headers: { [csrf.headerName]: csrf.token },
      data: { username: 'demo', password: 'Between2026!' },
    }),
  ).toBeOK()
})
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}

test('手机圈子照片目录自然堆叠，长圈名、三枚头像与人数不挤压', async ({ page }, testInfo) => {
  await page.route('**/api/circles/page*', async (route) => {
    const response = await route.fetch()
    const circles = await response.json()
    const template = circles.items[0]
    expect(template).toBeTruthy()
    await route.fulfill({
      json: { ...circles, items: [
        {
          ...template,
          id: 9981,
          name: '测试·一起远行',
          description: '一笑腾',
          memberCount: 1,
          postCount: 0,
          members: template.members.slice(0, 1),
        },
        {
          ...template,
          id: 9982,
          name: '我们几个有一个特别长的圈子名称',
          description: '不用很热闹，是我们就好。',
          memberCount: 128,
          postCount: 9999,
          members: Array.from({ length: 3 }, (_, id) => ({
            ...template.members[0],
            id: id + 40,
            displayName: '朋友' + id,
          })),
        },
      ] },
    })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/circles')
  const cards = page.locator('.circle-grid .circle-card')
  await expect(cards).toHaveCount(2)
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    await noOverflow(page)
    for (const card of await cards.all()) {
      const layout = await card.evaluate((element) => {
        const rect = element.getBoundingClientRect()
        const body = element.querySelector('.circle-card-content')!.getBoundingClientRect()
        const count = element.querySelector('.circle-card-count')!.getBoundingClientRect()
        return {
          height: rect.height,
          bottomGap: rect.bottom - body.bottom,
          countHeight: count.height,
          countWidth: count.width,
          available: body.width - 26,
        }
      })
      expect(layout.height).toBeLessThan(600)
      expect(layout.bottomGap).toBeLessThan(2)
      expect(layout.countHeight).toBeLessThan(32)
      expect(layout.countWidth).toBeLessThanOrEqual(layout.available + 1)
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await noOverflow(page)
  await page.screenshot({ path: testInfo.outputPath('circles-desktop.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('circles-mobile.png') })
})

test('手机导航有明确选中态，回忆与账号子页也高亮，铃铛直达通知页', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/circles')
  const nav = page.getByRole('navigation', { name: '主导航', exact: true })
  const circles = nav.getByRole('link', { name: '我的圈子', exact: true })
  await expect(circles).toHaveAttribute('aria-current', 'page')
  expect(await circles.evaluate((element) => getComputedStyle(element).color)).toBe('rgb(169, 72, 52)')
  await nav.getByRole('link', { name: '共同回忆', exact: true }).click()
  await expect(nav.getByRole('link', { name: '共同回忆', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await page.goto('/memories/timeline')
  await expect(nav.getByRole('link', { name: '共同回忆', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await page.goto('/security')
  await page.locator('.gallery-account-menu > summary').click()
  await expect(page.locator('.gallery-account-panel').getByRole('link', { name: '账号安全', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  await expect(page).toHaveURL(/\/notifications\?tab=/)
  await expect(page.getByRole('heading', { name: '通知中心', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: '通知预览', exact: true })).toHaveCount(0)
  await noOverflow(page)
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  await expect(page.getByRole('region', { name: '通知预览', exact: true })).toBeVisible()
})

test('管理员个人页先身份再照片，操作按钮不覆盖照片或彼此相交', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/profile')
  await expect(page.locator('.profile-header-actions .text-link')).toHaveCount(3)
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    await noOverflow(page)
    const cover = (await page.locator('.personal-profile-cover').boundingBox())!
    const buttons = await page.locator('.profile-header-actions .text-link').all()
    const bounds = await Promise.all(buttons.map((button) => button.boundingBox()))
    for (const box of bounds) {
      expect(box!.height).toBeGreaterThanOrEqual(44)
      expect(box!.y + box!.height).toBeLessThanOrEqual(cover.y)
    }
    for (let index = 1; index < bounds.length; index++) {
      const a = bounds[index - 1]!, b = bounds[index]!
      expect(b.x >= a.x + a.width - 1 || b.y >= a.y + a.height - 1).toBe(true)
    }
    expect(
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
    ).toEqual([])
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await noOverflow(page)
  await page.screenshot({ path: testInfo.outputPath('profile-desktop.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('profile-mobile.png') })
})

test('延迟筛选时保持个人列表高度，慢结果不覆盖新筛选，结束后也不把页面拉回', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/profile')
  const list = page.getByRole('region', { name: '个人记录列表', exact: true })
  await expect(list).toHaveAttribute('aria-busy', 'false')
  const original = (await (await page.request.get('/api/posts?scope=mine')).json()).items[0]
  expect(original).toBeTruthy()
  await page.route('**/api/posts?**', (route) =>
    route.fulfill({
      json: {
        items: Array.from({ length: 5 }, (_, index) => ({ ...original, id: 99000 + index })),
      },
    }),
  )
  await page.reload()
  await expect(list.locator('[data-post-id]')).toHaveCount(5)
  await page.unroute('**/api/posts?**')
  let release!: () => void
  const paused = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/posts?**', async (route) => {
    if (new URL(route.request().url()).searchParams.get('photosOnly') === 'true') await paused
    await route.fulfill({ json: { items: [] } })
  })
  const photoTab = page.getByRole('button', { name: '照片', exact: true })
  await photoTab.scrollIntoViewIfNeeded()
  const before = (await photoTab.boundingBox())!.y
  const scrollBefore = await page.evaluate(() => scrollY)
  await photoTab.click()
  await expect(list).toHaveAttribute('aria-busy', 'true')
  await expect(list.getByRole('status', { name: '正在读取记录' })).toBeVisible()
  expect(Math.abs((await photoTab.boundingBox())!.y - before)).toBeLessThan(2)
  expect(Math.abs((await page.evaluate(() => scrollY)) - scrollBefore)).toBeLessThan(2)
  await page.screenshot({ path: testInfo.outputPath('profile-filter-loading.png') })
  release()
  await expect(list).toHaveAttribute('aria-busy', 'false')
  expect(Math.abs((await photoTab.boundingBox())!.y - before)).toBeLessThan(2)
  await noOverflow(page)
})

test('快速切换个人筛选，迟到的旧请求不会替换当前结果', async ({ page }) => {
  await page.goto('/profile')
  const list = page.getByRole('region', { name: '个人记录列表', exact: true })
  await expect(list).toHaveAttribute('aria-busy', 'false')
  const original = (await (await page.request.get('/api/posts?scope=mine')).json()).items[0]
  expect(original).toBeTruthy()
  let release!: () => void
  const paused = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/posts?**', async (route) => {
    if (new URL(route.request().url()).searchParams.get('photosOnly') === 'true') {
      await paused
      await route.fulfill({ json: { items: [] } })
    } else
      await route.fulfill({
        json: { items: [{ ...original, id: 99887, kind: 'MEMORY', title: '当前筛选的回忆' }] },
      })
  })
  // 在切换前监听旧请求，浏览器允许在第二次切换时取消第一次请求。
  const photosRequest = page.waitForRequest(request => {
    const url = new URL(request.url())
    return url.pathname === '/api/posts' && url.searchParams.get('photosOnly') === 'true'
  })
  await page.getByRole('button', { name: '照片', exact: true }).click()
  const stale = await photosRequest
  await expect(list).toHaveAttribute('aria-busy', 'true')
  await page.getByRole('button', { name: '共同回忆', exact: true }).click()
  await expect(list).toContainText('当前筛选的回忆')
  release()
  const staleResponse = await stale.response()
  if (staleResponse) await staleResponse.finished()
  else expect(stale.failure()?.errorText).toMatch(/ABORTED|CANCELLED/i)
  await expect(list).toContainText('当前筛选的回忆')
  await expect(list.locator('[data-post-id="99887"]')).toHaveCount(1)
})

test('日常筛选延迟时保持筛选栏位置，空结果保留一屏阅读区域', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const list = page.getByRole('region', { name: '记录列表', exact: true })
  await expect(list).toHaveAttribute('aria-busy', 'false')
  let release!: () => void
  const paused = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/posts?**', async (route) => {
    await paused
    await route.fulfill({ json: { items: [] } })
  })
  const photos = page.getByRole('button', { name: '照片', exact: true })
  await photos.scrollIntoViewIfNeeded()
  const before = (await photos.boundingBox())!.y
  await photos.click()
  await expect(list).toHaveAttribute('aria-busy', 'true')
  await expect(list.getByRole('status').filter({ hasText: '正在更新记录' })).toBeVisible()
  await expect(list.locator('[data-post-id]').first()).toBeVisible()
  expect(Math.abs((await photos.boundingBox())!.y - before)).toBeLessThan(2)
  release()
  await expect(list).toHaveAttribute('aria-busy', 'false')
  await expect(list).toContainText('还没有照片记录')
  expect(Math.abs((await photos.boundingBox())!.y - before)).toBeLessThan(2)
})
