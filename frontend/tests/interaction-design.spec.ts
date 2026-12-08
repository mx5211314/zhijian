import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { openAccessibility } from './helpers/accessibility'

const username = 'interaction_' + randomUUID().slice(0, 8)
const password = 'Between2026!'
async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  return response.json()
}
test.beforeAll(async ({ request }) => {
  expect((await (await request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(request, '/auth/register', {
    username,
    password,
    confirmPassword: password,
    displayName: '交互检查',
    invitation: '',
  })
  await write(request, '/circles', {
    name: '一起回看',
    description: '',
    coverKey: 'forest',
  })
})
test.beforeEach(async ({ page }) => {
  await write(page.request, '/auth/login', { username, password })
})
async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
}
async function touchable(control: Locator) {
  const box = (await control.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
}
async function visibleAboveNavigation(control: Locator) {
  await expect(control).toBeInViewport({ ratio: 1 })
  expect(
    await control.evaluate((node) => {
      const box = node.getBoundingClientRect()
      const header = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0
      const nav = document.querySelector('.mobile-nav')
      const bottom =
        nav && getComputedStyle(nav).display !== 'none'
          ? nav.getBoundingClientRect().top
          : innerHeight
      return box.top >= Math.max(0, header) && box.bottom <= bottom
    }),
  ).toBe(true)
}

for (const width of [320, 390, 430, 1440]) {
  test(`${width}px：个人工具有独立命中区域，底部可收起并归还焦点`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 820 })
    await ready(page, '/profile')
    const panel = page.locator('.profile-shortcuts-details')
    const trigger = panel.locator('summary')
    await touchable(trigger)
    await trigger.click()
    await expect(trigger).toContainText('收起')
    await expect(
      panel.getByRole('navigation', { name: '更多空间工具', exact: true }).getByRole('link'),
    ).toHaveCount(2)
    await expect(
      panel.getByRole('navigation', { name: '整理与备份', exact: true }).getByRole('link'),
    ).toHaveCount(4)
    const links = panel.getByRole('link')
    await expect(links).toHaveCount(6)
    for (const link of await links.all()) {
      await touchable(link)
      const style = await link.evaluate((node) => {
        const s = getComputedStyle(node)
        return {
          border: parseFloat(s.borderTopWidth),
          radius: parseFloat(s.borderRadius),
          display: getComputedStyle(node.querySelector('small')!).display,
        }
      })
      expect(style.border).toBeGreaterThanOrEqual(1)
      expect(style.radius).toBeGreaterThanOrEqual(6)
      expect(style.display).not.toBe('none')
    }
    await fits(page)
    if (width === 390 || width === 1440)
      await panel.screenshot({ path: info.outputPath('profile-tools.png') })
    await panel.getByRole('button', { name: '收起更多工具', exact: true }).click()
    await expect(panel).not.toHaveAttribute('open')
    await expect(trigger).toBeFocused()
    await visibleAboveNavigation(trigger)
    await trigger.press('Enter')
    const migration = panel.getByRole('link', { name: /批量导入与迁移/ })
    await expect(migration).toHaveAttribute('href', '/data-migration')
    await migration.focus()
    await migration.press('Escape')
    await expect(trigger).toBeFocused()
    await expect(panel).not.toHaveAttribute('open')
    const account = page.locator('.profile-tools-compact')
    await account.locator('summary').click()
    await expect(
      account.getByRole('navigation', { name: '个人工具与账号' }).getByRole('link'),
    ).toHaveCount(3)
    await account.getByRole('link', { name: /关系档案/ }).click()
    await expect(page).toHaveURL((url) => url.pathname === '/relationships')
  })

  test(`${width}px：筛选即时生效，底部收起保留条件并支持分层 Escape`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    await ready(page, '/')
    const search = page.getByRole('region', { name: '记录搜索与筛选' })
    const trigger = search.locator('.content-filter-toggle')
    await trigger.click()
    await expect(trigger).toContainText('收起筛选')
    await search.getByRole('checkbox', { name: '只看有照片的内容', exact: true }).check()
    await expect(search).toContainText('有照片')
    await expect(search).toContainText('选择后即时生效')
    await touchable(search.locator('.content-search-scope summary'))
    const footer = search
      .locator('.content-filter-footer')
      .getByRole('button', { name: '收起筛选', exact: true })
    await touchable(footer)
    await footer.click()
    await expect(search.locator('.content-filter-fields')).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(trigger).toHaveAccessibleName(/1 项条件已生效/)
    await visibleAboveNavigation(trigger)
    await trigger.click()
    await expect(
      search.getByRole('checkbox', { name: '只看有照片的内容', exact: true }),
    ).toBeChecked()
    const circle = search.getByRole('combobox', { name: '按圈子筛选', exact: true })
    await circle.click()
    await circle.press('Escape')
    await expect(page.getByRole('listbox', { name: '按圈子筛选', exact: true })).toHaveCount(0)
    await expect(search.locator('.content-filter-fields')).toBeVisible()
    await circle.press('Escape')
    await expect(search.locator('.content-filter-fields')).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await search.getByRole('button', { name: '全部清除', exact: true }).click()
    await expect(search.locator('.content-search-active')).toHaveCount(0)
    await fits(page)
  })

  test(`${width}px：首页偏好底部收起，常用圈子选择保留并有保存反馈`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    await ready(page, '/')
    const panel = page.locator('.homepage-preferences')
    const trigger = panel.locator('summary')
    await trigger.click()
    await expect(trigger).toContainText('收起')
    const favorite = panel.getByRole('button', { name: '一起回看', exact: true })
    const initial = (await favorite.getAttribute('aria-pressed')) === 'true'
    await favorite.click()
    await expect(favorite).toHaveAttribute('aria-pressed', String(!initial))
    await expect(panel).toHaveAttribute('open')
    await expect(panel.getByRole('status')).toContainText('已保存')
    await panel.getByRole('button', { name: '收起首页偏好', exact: true }).click()
    await expect(trigger).toBeFocused()
    await visibleAboveNavigation(trigger)
    await trigger.click()
    await expect(favorite).toHaveAttribute('aria-pressed', String(!initial))
    await favorite.click()
    await expect(favorite).toHaveAttribute('aria-pressed', String(initial))
    await expect(panel.getByRole('status')).toContainText('已保存')
    await fits(page)
  })
}

test.describe('手机真实触摸', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  test('工具说明文字可直接导航，选中当前页更多入口也会收起', async ({ page }) => {
    await ready(page, '/profile')
    const panel = page.locator('.profile-shortcuts-details')
    await panel.locator('summary').tap()
    await panel
      .getByRole('link', { name: /个人数据导出/ })
      .locator('small')
      .tap()
    await expect(page).toHaveURL((url) => url.pathname === '/data-export')
    await ready(page, '/saved')
    const more = page.locator('.app-utilities')
    await more.locator(':scope > summary').tap()
    await more.getByRole('link', { name: '我的收藏', exact: true }).tap()
    await expect(more).not.toHaveAttribute('open')
    await expect(page).toHaveURL((url) => url.pathname === '/saved')
  })
})

test('320px 大字高对比度下工具入口和筛选仍可操作', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await ready(page, '/profile')
  await openAccessibility(page)
  await page.getByLabel('大字和大按钮', { exact: false }).check()
  await page.getByLabel('高对比度', { exact: false }).check()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  const panel = page.locator('.profile-shortcuts-details')
  await panel.locator('summary').click()
  await fits(page)
  const violations = await new AxeBuilder({ page }).include('.profile-shortcuts-details').analyze()
  expect(violations.violations).toEqual([])
  for (const link of await panel.getByRole('link').all()) await touchable(link)
  await panel.getByRole('button', { name: '收起更多工具', exact: true }).click()
  await ready(page, '/')
  const search = page.getByRole('region', { name: '记录搜索与筛选' })
  await search.locator('.content-filter-toggle').click()
  await fits(page)
  await search.locator('.content-filter-footer button').click()
  await expect(search.locator('.content-filter-toggle')).toBeFocused()
})

test('320px 系统根字号放大与强制色下工具和筛选入口完整', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await ready(page, '/profile')
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  const panel = page.locator('.profile-shortcuts-details')
  await panel.locator('summary').click()
  await fits(page)
  const axe = await new AxeBuilder({ page }).include('.profile-shortcuts-details').analyze()
  expect(axe.violations).toEqual([])
  await page.emulateMedia({ forcedColors: 'active' })
  await fits(page)
  const link = panel.getByRole('link', { name: /个人数据导出/ })
  await touchable(link)
  expect(await link.evaluate(node => parseFloat(getComputedStyle(node).borderTopWidth))).toBeGreaterThanOrEqual(1)
  await panel.getByRole('button', { name: '收起更多工具', exact: true }).click()
  await expect(panel.locator('summary')).toBeFocused()
})

for (const status of ['PENDING', 'DECLINED', 'REFUSED', 'ACCEPTED'] as const) {
  test(`聊天 ${status} 仅显示可执行菜单，支持关闭与取消操作`, async ({ page }) => {
    const conversation = {
      id: 501,
      peer: { id: 999, displayName: '聊天检查', avatarColor: 'sage' },
      status,
      incoming: true,
      blocked: false,
      canSend: status === 'ACCEPTED',
      unreadCount: 0,
      preview: '保留的聊天内容',
      updatedAt: '2026-12-07T00:00:00Z',
    }
    let mutations = 0
    await page.route('**/api/messages/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      if (route.request().method() === 'POST') {
        mutations++
        await route.fulfill({ json: {} })
        return
      }
      const data = path.endsWith('/settings')
        ? { receiveMode: 'REQUESTS', interests: [] }
        : path.endsWith('/contacts')
          ? []
          : path.endsWith('/conversations')
            ? { items: [conversation], nextCursor: null }
            : path.endsWith('/501')
              ? {
                  conversation,
                  messages: [
                    {
                      id: 1,
                      mine: false,
                      body: '保留的聊天内容',
                      removed: false,
                      createdAt: conversation.updatedAt,
                    },
                  ],
                  nextCursor: null,
                }
              : {}
      await route.fulfill({ json: data })
    })
    await ready(page, '/messages/501')
    await expect(page.locator('.message-line')).toContainText('保留的聊天内容')
    const menu = page.locator('.message-options')
    if (status !== 'ACCEPTED') {
      await expect(menu).toHaveCount(0)
      return
    }
    const trigger = menu.locator('summary')
    await trigger.click()
    await expect(menu.getByRole('button', { name: '不再接收这个聊天', exact: true })).toBeVisible()
    await page.getByRole('heading', { name: '聊天检查', exact: true }).click()
    await expect(menu).not.toHaveAttribute('open')
    await trigger.click()
    await trigger.press('Escape')
    await expect(trigger).toBeFocused()
    await expect(menu).not.toHaveAttribute('open')
    await trigger.click()
    await menu.getByRole('button', { name: '不再接收这个聊天', exact: true }).click()
    const confirm = page.getByRole('alertdialog', { name: '停止接收这个聊天的消息？', exact: true })
    await expect(confirm).toBeVisible()
    await expect(menu).not.toHaveAttribute('open')
    await confirm.getByRole('button', { name: '取消', exact: true }).click()
    expect(mutations).toBe(0)
    await expect(page.locator('.message-line')).toContainText('保留的聊天内容')
    await fits(page)
  })
}
