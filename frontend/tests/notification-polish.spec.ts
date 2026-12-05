import { openAccessibility } from './helpers/accessibility'
import { test, expect, type Route } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import type { Announcement } from '../src/types'

function updates(): Announcement[] {
  return Array.from({ length: 25 }, (_, index) => ({
    id: index + 1,
    revision: 1,
    title: '把日子里的小事，好好留住 ' + (index + 1),
    summary: '新的故事、朋友的回应，和我们一起慢慢变好的空间。',
    body: '从熟悉的小事开始，翻看属于我们的共同回忆。',
    kind: index % 4 === 0 ? 'NOTICE' : 'UPDATE',
    occurredOn: '2026-11-' + String(Math.floor(index / 5) + 1).padStart(2, '0'),
    publishedAt: '2026-11-25T08:00:00Z',
    updatedAt: '2026-11-25T08:00:00Z',
    historical: false,
    read: false,
  }))
}

test.beforeEach(async ({ page, baseURL }) => {
  expect(['http://127.0.0.1:5174', 'http://127.0.0.1:5184']).toContain(baseURL)
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const login = await page.request.post('/api/auth/login', {
    headers: { [csrf.headerName]: csrf.token },
    data: { username: 'demo', password: 'Between2026!' },
  })
  await expect(login).toBeOK()
})

test('通知选中位置稳定，圆角焦点与排序支持键盘，桌面和手机不溢出', async ({ page }, testInfo) => {
  const rows = updates()
  await page.route('**/api/announcements/summary', (route) =>
    route.fulfill({ json: { unreadCount: 25, items: rows.slice(-3) } }),
  )
  await page.route(/\/api\/announcements(?:\?|$)/, (route) => {
    const newest = new URL(route.request().url()).searchParams.get('order') === 'newest'
    return route.fulfill({
      json: { items: (newest ? [...rows].reverse() : rows).slice(0, 12), nextCursor: 'more' },
    })
  })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  const link = page.locator('.notification-trigger')
  await expect(link.locator('.notification-count')).toBeVisible()
  async function positions() {
    return Promise.all(
      [link.locator('svg'), link.locator('.notification-label'), link.locator('.notification-count')].map((part) =>
        part.boundingBox(),
      ),
    )
  }
  const before = await positions()
  await link.click()
  await page.locator('.notification-preview-shortcuts').getByRole('button', { name: '系统公告', exact: true }).click()
  await page.locator('.notification-preview-all').click()
  await expect(page).toHaveURL(/notifications/)
  const after = await positions()
  for (let i = 0; i < before.length; i++) {
    expect(Math.abs(after[i]!.x - before[i]!.x)).toBeLessThan(1)
    expect(Math.abs(after[i]!.y - before[i]!.y)).toBeLessThan(1)
  }
  expect(await link.evaluate((node) => getComputedStyle(node, '::after').content)).toBe('none')
  const search = page.getByRole('textbox', { name: '搜索有权限查看的记录', exact: true })
  await search.click()
  expect(await search.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('none')
  expect(
    await page.locator('.search-box').evaluate((node) => getComputedStyle(node).boxShadow),
  ).not.toBe('none')
  await page.screenshot({ path: testInfo.outputPath('notification-desktop.png') })
  const order = page.getByRole('group', { name: '公告排序', exact: true })
  const oldest = order.getByRole('button', { name: '从最早开始', exact: true })
  const newest = order.getByRole('button', { name: '最新在前', exact: true })
  await oldest.click()
  await page.keyboard.press('Tab')
  await expect(newest).toBeFocused()
  expect(await newest.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('none')
  expect(await newest.evaluate((node) => getComputedStyle(node).boxShadow)).not.toBe('none')
  await page.keyboard.press('Enter')
  await expect(newest).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-announcement-id]').first()).toHaveAttribute(
    'data-announcement-id',
    '25',
  )
  for (const width of [700, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (width < 540) {
      for (const tab of await page
        .getByRole('group', { name: '通知分类', exact: true })
        .getByRole('button')
        .all()) {
        expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect(await tab.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
        expect(await tab.evaluate((node) => node.scrollHeight <= node.clientHeight + 1)).toBe(true)
      }
    }
  }
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
  await page.screenshot({ path: testInfo.outputPath('notification-mobile.png'), fullPage: true })
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /高对比度/ }).check()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '展开搜索', exact: true }).click()
  await search.click()
  expect(await search.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('solid')
  await page.emulateMedia({ forcedColors: 'active' })
  expect(await search.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('solid')
})

for (const touch of [false, true]) {
  test.describe(touch ? '手机浏览器' : '桌面浏览器', () => {
    test.use({ hasTouch: touch, isMobile: touch })
    test(
      '公告正文隐藏滚动条后仍可' + (touch ? '触摸' : '滚轮') + '滚动并读到末尾',
      async ({ page }, info) => {
        await page.setViewportSize({ width: touch ? 390 : 1280, height: 844 })
        await page.emulateMedia({ reducedMotion: 'reduce' })
        const row: Announcement = {
          ...updates()[0]!,
          title: '长公告滚动兼容验证',
          read: true,
          body: Array.from(
            { length: 40 },
            (_, index) =>
              '第 ' + (index + 1) + ' 段：把朋友们分享的日常好好留住，继续阅读属于我们的共同回忆。',
          ).join('\n\n'),
        }
        await page.route(/\/api\/announcements(?:\?|$)/, (route) =>
          route.fulfill({ json: { items: [row] } }),
        )
        await page.route('**/api/announcements/' + row.id, (route) => route.fulfill({ json: row }))
        let receiveSecurity!: (route: Route) => void
        const pendingSecurity = new Promise<Route>((resolve) => {
          receiveSecurity = resolve
        })
        await page.route('**/api/auth/security/summary', (route) => receiveSecurity(route))
        await page.goto('/notifications?tab=announcements')
        await page.getByRole('button', { name: row.title, exact: true }).click()
        const dialog = page.getByRole('dialog', { name: '站点公告', exact: true })
        await expect(dialog).toBeVisible()
        const backgroundScroll = await page.evaluate(() => window.scrollY)
        // 提醒迟到时插入背景，弹窗打开期间不能由滚动锚定推移页面。
        await (
          await pendingSecurity
        ).fulfill({
          json: { unreadCount: 1, alerts: [{ title: '新设备登录' }] },
        })
        await expect(page.getByRole('status', { name: '账号安全提醒', exact: true })).toBeVisible()
        expect(await page.evaluate(() => window.scrollY)).toBe(backgroundScroll)
        const style = await dialog.evaluate((node) => ({
          scrollbar: getComputedStyle(node).scrollbarWidth,
          webkitScrollbar: getComputedStyle(node, '::-webkit-scrollbar').display,
          overflow: getComputedStyle(node).overflowY,
          content: node.scrollHeight,
          viewport: node.clientHeight,
        }))
        expect(style.scrollbar).toBe('none')
        expect(style.webkitScrollbar).toBe('none')
        expect(['auto', 'scroll']).toContain(style.overflow)
        expect(style.content).toBeGreaterThan(style.viewport)
        if (touch) {
          const cdp = await page.context().newCDPSession(page)
          try {
            const bounds = (await dialog.boundingBox())!
            const x = bounds.x + bounds.width / 2,
              y = bounds.y + bounds.height * 0.7
            await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchStart',
              touchPoints: [{ x, y }],
            })
            for (let step = 1; step <= 10; step++) {
              await cdp.send('Input.dispatchTouchEvent', {
                type: 'touchMove',
                touchPoints: [{ x, y: y - step * 24 }],
              })
              // 按真实触摸帧间隔发送，让浏览器处理原生滚动链。
              await page.waitForTimeout(18)
            }
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          } finally {
            await cdp.detach()
          }
        } else {
          await dialog.locator('.announcement-reader-body').hover({ position: { x: 40, y: 40 } })
          await page.mouse.wheel(0, 350)
        }
        await expect.poll(() => dialog.evaluate((node) => node.scrollTop)).toBeGreaterThan(40)
        await expect(dialog).toBeVisible()
        expect(await page.evaluate(() => window.scrollY)).toBe(backgroundScroll)
        await dialog.locator('.announcement-reader-footer').scrollIntoViewIfNeeded()
        await expect(dialog.locator('.announcement-reader-footer')).toBeInViewport()
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        )
        await dialog.evaluate((node) => {
          node.scrollTop = 0
        })
        await page.screenshot({
          path: info.outputPath(
            touch ? 'announcement-reader-mobile.png' : 'announcement-reader-desktop.png',
          ),
        })
        await dialog.getByRole('button', { name: '关闭', exact: true }).click()
        await expect(dialog).not.toBeVisible()
      },
    )
  })
}

test('时间线连续展开保留前文，跨批次失败原位重试，预取内容不误标已读', async ({ page }) => {
  const rows = updates()
  let failNextBatch = true
  const requestedCursors: (string | null)[] = []
  const marked: number[][] = []
  await page.route('**/api/announcements/summary', (route) =>
    route.fulfill({ json: { unreadCount: 25, items: rows.slice(-3) } }),
  )
  await page.route('**/api/announcements/read', async (route) => {
    const ids = route
      .request()
      .postDataJSON()
      .items.map((item: { id: number }) => item.id)
    marked.push(ids)
    await route.fulfill({ json: { markedIds: ids } })
  })
  await page.route(/\/api\/announcements(?:\?|$)/, async (route) => {
    const params = new URL(route.request().url()).searchParams
    const cursor = params.get('cursor')
    if (params.get('order') === 'oldest') requestedCursors.push(cursor)
    if (cursor === 'edge-12' && failNextBatch) {
      failNextBatch = false
      await route.fulfill({ status: 500, json: { message: '更多更新暂时没取到，请重试。' } })
      return
    }
    const offset = cursor ? Number(cursor.slice(5)) : 0
    const ordered = params.get('order') === 'newest' ? [...rows].reverse() : rows
    await route.fulfill({
      json: {
        items: ordered.slice(offset, offset + 12),
        nextCursor: offset + 12 < rows.length ? 'edge-' + (offset + 12) : undefined,
      },
    })
  })
  await page.goto('/notifications')
  // 本用例专门验证从早到晚连续展开，显式切换而不依赖默认排序。
  await page.getByRole('button', { name: '从最早开始', exact: true }).click()
  const entries = page.locator('[data-announcement-id]')
  const continuation = page.getByRole('region', { name: '继续浏览公告', exact: true })
  const more = continuation.getByRole('button', { name: '展开更多更新', exact: true })
  await expect(entries).toHaveCount(6)
  await expect(more).toHaveCount(0)
  await expect(page.getByRole('button', { name: '上一页', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '已展开标为已读', exact: true }).click()
  await expect(page.locator('.announcement-entry .announcement-read')).toHaveCount(6)
  expect(marked).toEqual([[1, 2, 3, 4, 5, 6]])
  await continuation.scrollIntoViewIfNeeded()
  await expect(continuation).toContainText('已展开 12 项')
  await expect(entries.first()).toHaveAttribute('data-announcement-id', '1')
  await expect(page.locator('.announcement-entry .announcement-unread')).toHaveCount(6)
  await expect(page.locator('[data-announcement-date="2026-11-02"]')).toHaveCount(1)
  await continuation.scrollIntoViewIfNeeded()
  await expect(page.getByRole('alert')).toContainText('更多更新暂时没取到')
  await expect(continuation).toContainText('已展开 12 项')
  await expect(entries).toHaveCount(12)
  await expect(entries.first()).toHaveAttribute('data-announcement-id', '1')
  await page.getByRole('button', { name: '重试展开更新', exact: true }).click()
  await expect(continuation).toContainText('已展开 18 项')
  await expect(entries.first()).toHaveAttribute('data-announcement-id', '1')
  await expect(entries).toHaveCount(18)
  expect(requestedCursors).toEqual([null, 'edge-12', 'edge-12'])
  await continuation.scrollIntoViewIfNeeded()
  await expect(continuation).toContainText('已展开 24 项')
  await expect(entries).toHaveCount(24)
  await continuation.scrollIntoViewIfNeeded()
  await expect(continuation).toContainText('已展开 25 项')
  await expect(continuation).toContainText('已读到这段时间的全部更新')
  await expect(entries).toHaveCount(25)
  await expect(more).toHaveCount(0)
  await page.getByRole('button', { name: '返回顶部', exact: true }).click()
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(4)
  await expect(page.locator('.announcement-list-heading')).toBeFocused()
  await page
    .getByRole('group', { name: '公告排序', exact: true })
    .getByRole('button', { name: '最新在前', exact: true })
    .click()
  await expect(continuation).toContainText('已展开 6 项')
  await expect(entries).toHaveCount(6)
  await expect(entries.first()).toHaveAttribute('data-announcement-id', '25')
})

test('手机公告下滑自动追加，返回顶部箭头避开主导航，回顶保留已加载内容', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rows = updates().slice(0, 19)
  await page.route(/\/api\/announcements(?:\?|$)/, (route) => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor')
    const offset = cursor ? Number(cursor) : 0
    return route.fulfill({
      json: {
        items: rows.slice(offset, offset + 12),
        nextCursor: offset + 12 < rows.length ? String(offset + 12) : undefined,
      },
    })
  })
  await page.goto('/notifications?tab=announcements')
  const entries = page.locator('[data-announcement-id]')
  const end = page.getByRole('region', { name: '继续浏览公告', exact: true })
  await expect(entries).toHaveCount(6)
  await page.screenshot({ path: testInfo.outputPath('notifications-mobile-top.png') })
  for (const count of [12, 18, 19]) {
    await end.scrollIntoViewIfNeeded()
    await expect(entries).toHaveCount(count)
  }
  const back = page.getByRole('button', { name: '返回顶部', exact: true })
  await expect(back).toBeVisible()
  const backBox = (await back.boundingBox())!
  const nav = (await page.getByRole('navigation', { name: '移动导航' }).boundingBox())!
  expect(backBox.y + backBox.height).toBeLessThan(nav.y)
  expect(backBox.width).toBeGreaterThanOrEqual(44)
  await page.screenshot({ path: testInfo.outputPath('notifications-mobile-bottom.png') })
  await back.click()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
  await expect(entries).toHaveCount(19)
  await expect(back).toHaveCount(0)
})
