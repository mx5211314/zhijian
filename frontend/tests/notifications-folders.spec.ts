import { openAccessibility } from './helpers/accessibility'
import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test.beforeEach(async ({ page }) => {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  await expect(
    await page.request.post('/api/auth/login', {
      data: { username: 'demo', password: 'Between2026!' },
      headers: { [csrf.headerName]: csrf.token },
    }),
  ).toBeOK()
})

test('公告默认最新在前，切换最早后重新进入仍优先显示最新', async ({ page }) => {
  const orders: (string | null)[] = []
  const rows = [26, 25].map((id) => ({
    id,
    revision: 1,
    title: '公告 ' + id,
    body: '公告正文',
    summary: '公告概要',
    kind: 'UPDATE',
    occurredOn: '2026-11-' + id,
    publishedAt: '2026-11-26T08:00:00Z',
    updatedAt: '2026-11-26T08:00:00Z',
    historical: false,
    read: true,
  }))
  await page.route(/[/]api[/]announcements(?:[?]|$)/, (route) => {
    const order = new URL(route.request().url()).searchParams.get('order')
    orders.push(order)
    return route.fulfill({ json: { items: order === 'oldest' ? [...rows].reverse() : rows } })
  })
  await page.goto('/notifications')
  const newest = page.getByRole('button', { name: '最新在前', exact: true })
  const entries = page.locator('[data-announcement-id]')
  await expect(newest).toHaveAttribute('aria-pressed', 'true')
  await expect(entries.first()).toHaveAttribute('data-announcement-id', '26')
  expect(orders[0]).toBe('newest')
  await page.getByRole('button', { name: '从最早开始', exact: true }).click()
  await expect(entries.first()).toHaveAttribute('data-announcement-id', '25')
  await page.reload()
  await expect(newest).toHaveAttribute('aria-pressed', 'true')
  await expect(entries.first()).toHaveAttribute('data-announcement-id', '26')
})

async function assertTabs(page: Page) {
  const group = page.getByRole('group', { name: '通知分类', exact: true })
  const measurements = await group.locator(':scope > button').evaluateAll((buttons) =>
    buttons.map((button) => {
      const bounds = button.getBoundingClientRect()
      const text = document.createRange()
      text.selectNodeContents(button.firstChild!)
      const label = text.getBoundingClientRect()
      const badge = button.querySelector('span')!.getBoundingClientRect()
      return {
        whiteSpace: getComputedStyle(button).whiteSpace,
        lineHeight: parseFloat(getComputedStyle(button).lineHeight),
        labelHeight: label.height,
        height: bounds.height,
        within: label.left >= bounds.left && badge.right <= bounds.right + 1,
        separate: label.right <= badge.left || label.bottom <= badge.top + 1,
        fits: button.scrollWidth <= button.clientWidth + 1,
        badgeWidth: badge.width,
      }
    }),
  )
  expect(measurements).toHaveLength(3)
  for (const item of measurements) {
    expect(item.labelHeight).toBeLessThanOrEqual(item.lineHeight + 1)
    expect(item.height).toBeGreaterThanOrEqual(44)
    expect(item.within).toBe(true)
    expect(item.separate).toBe(true)
    expect(item.fits).toBe(true)
    expect(item.badgeWidth).toBeGreaterThan(18)
  }
  const overflow = await page.evaluate(() => ({
    width: innerWidth,
    document: document.documentElement.scrollWidth,
    elements: [...document.querySelectorAll('body *')]
      .filter((node) => {
        const r = node.getBoundingClientRect()
        return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1)
      })
      .slice(0, 8)
      .map((node) => ({
        tag: node.tagName,
        class: node.className,
        width: node.getBoundingClientRect().width,
      })),
  }))
  expect(overflow.document, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.width)
}

test('十一类通知均带三位未读数，选中和大字模式名称不拆字不挤压', async ({ page }, info) => {
  const now = '2026-11-26T08:00:00Z'
  const notices = Array.from({ length: 123 }, (_, index) => ({
    id: index + 1,
    circleId: 1,
    itemId: 1,
    itemName: '共享物品',
    loanId: 1,
    kind: 'REQUEST',
    capsuleId: 1,
    title: '通知',
    opensOn: '2026-11-27',
    body: '内容',
    activityId: 1,
    postId: 1,
    postTitle: '记录',
    actor: { id: 1, displayName: '朋友' },
    read: false,
    createdAt: now,
  }))
  await page.route('**/api/announcements/summary', (route) =>
    route.fulfill({ json: { unreadCount: 123, items: [] } }),
  )
  await page.route('**/api/join-requests/summary', (route) =>
    route.fulfill({ json: { pendingCount: 123, resultCount: 0, pending: [], results: [] } }),
  )
  await page.route('**/api/notifications/unread', (route) =>
    route.fulfill({
      json: {
        total: 1230,
        categories: {
          items: 123,
          capsules: 123,
          occasions: 123,
          requests: 123,
          announcements: 123,
          comments: 123,
          mentions: 123,
          contributions: 123,
          activities: 123,
          security: 123,
          responses: 369,
        },
      },
    }),
  )
  for (const path of [
    'shared-item-notices',
    'capsules/notices',
    'occasion-notices',
    'notifications',
  ])
    await page.route('**/api/' + path, (route) => route.fulfill({ json: notices }))
  await page.goto('/notifications')
  await expect(page.locator('.notification-center-tabs > button > span')).toHaveText(['369', '123', '123'])
  const secondary = page.getByRole('combobox', { name: '其他提醒', exact: true })
  await secondary.click()
  const secondaryMenu = page.getByRole('listbox', { name: '其他提醒', exact: true })
  const secondaryOptions = secondaryMenu.getByRole('option').filter({ hasText: '123 条未读' })
  await expect(secondaryOptions).toHaveCount(8)
  const names = await secondaryOptions.allTextContents()
  await page.keyboard.press('Escape')
  for (const width of [1440, 1200, 1024, 768, 540, 430, 390, 320]) {
    await page.setViewportSize({ width, height: 950 })
    await assertTabs(page)
    if (width === 1200 || width === 390)
      await page.screenshot({ path: info.outputPath('notifications-' + width + '.png') })
  }
  const group = page.getByRole('group', { name: '通知分类', exact: true })
  for (const button of await group.locator(':scope > button').all()) {
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await assertTabs(page)
  }
  for (const name of names) {
    await secondary.click()
    const option = secondaryMenu.getByRole('option', { name: name.trim(), exact: true })
    expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(await option.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await option.click()
    await assertTabs(page)
  }
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.keyboard.press('Escape')
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 950 })
    await assertTabs(page)
  }
  // 铃铛使用相同分类和未读数据，长名称及三位数也要完整保留。
  for (const width of [1440, 768]) {
    await page.setViewportSize({ width, height: 700 })
    await page.getByRole('button', { name: '查看通知', exact: true }).click()
    const preview = page.getByRole('region', { name: '通知预览', exact: true })
    const category = preview.getByRole('combobox', { name: '通知分类', exact: true })
    await expect(
      preview.getByRole('group', { name: '常用通知', exact: true }).getByRole('button'),
    ).toHaveCount(3)
    await expect(category).toHaveCount(0)
    await preview.getByRole('button', { name: '筛选', exact: true }).click()
    await category.click()
    const menu = page.getByRole('listbox', { name: '通知分类', exact: true })
    await expect(menu.getByRole('option')).toHaveCount(11)
    for (const option of await menu.getByRole('option').all()) {
      expect(await option.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    await page.keyboard.press('Escape')
    await expect(preview).toBeVisible()
    const bounds = (await preview.boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(700)
    await page.screenshot({ path: info.outputPath('bell-large-counts-' + width + '.png') })
    await category.click()
    await menu.getByRole('option', { name: /^账号安全/ }).click()
    const all = preview.getByRole('link', { name: '查看全部安全记录', exact: true })
    await all.scrollIntoViewIfNeeded()
    await expect(all).toBeInViewport()
    await page.keyboard.press('Escape')
    await expect(preview).toHaveCount(0)
  }
})

test('新建收藏夹与区块标题对齐，弹窗保存及取消保留列表和查看范围', async ({ page }, info) => {
  for (const width of [1440, 768, 430, 390, 320]) {
    await page.setViewportSize({ width, height: 950 })
    await page.goto('/saved')
    await expect(page.getByRole('region', { name: '记录列表', exact: true })).toHaveAttribute(
      'aria-busy',
      'false',
    )
    const folders = page.getByRole('region', { name: '个人收藏夹', exact: true })
    const add = folders.getByRole('button', { name: '新建收藏夹', exact: true })
    const select = folders.getByRole('combobox', { name: '选择收藏夹', exact: true })
    const count = await page.locator('[data-post-id]').count()
    const heading = folders.locator('.bookmark-folders-heading > div')
    const label = heading.locator('h2')
    const labelBox = (await heading.boundingBox())!,
      addBox = (await add.boundingBox())!
    expect(Math.abs(labelBox.y + labelBox.height / 2 - addBox.y - addBox.height / 2)).toBeLessThan(
      1,
    )
    expect(addBox.x).toBeGreaterThanOrEqual(labelBox.x + labelBox.width)
    expect(addBox.height).toBeGreaterThanOrEqual(44)
    expect(
      await label.evaluate((node) => {
        const text = document.createRange()
        text.selectNodeContents(node)
        return text.getClientRects().length
      }),
    ).toBe(1)
    if (width <= 430) {
      const selectedBox = (await select.boundingBox())!
      const sortBox = (await folders
        .getByRole('combobox', { name: '收藏排序', exact: true })
        .boundingBox())!
      expect(sortBox.y).toBeGreaterThanOrEqual(selectedBox.y + selectedBox.height + 8)
    }
    const selectedLabel = await select.innerText()
    if (width === 1440 || width === 390)
      await page.screenshot({ path: info.outputPath('folders-' + width + '.png') })
    await add.click()
    const dialog = page.getByRole('dialog', { name: '新建收藏夹', exact: true })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByLabel('收藏夹名称', { exact: true })).toBeFocused()
    await dialog
      .getByLabel('收藏夹名称', { exact: true })
      .fill('旅行片段 ' + randomUUID().slice(0, 8))
    if (width === 1440 || width === 390)
      await page.screenshot({ path: info.outputPath('folders-edit-' + width + '.png') })
    await dialog.getByRole('button', { name: '保存收藏夹', exact: true }).click()
    await expect(dialog).not.toBeVisible()
    await expect(add).toBeFocused()
    await expect(select).toHaveText(selectedLabel)
    await expect(page.locator('[data-post-id]')).toHaveCount(count)
    await add.click()
    await dialog.getByRole('button', { name: '取消', exact: true }).click()
    await expect(dialog).not.toBeVisible()
    await expect(add).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
