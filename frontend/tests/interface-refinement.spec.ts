import { openAccessibility } from './helpers/accessibility'
import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'

async function write(page: Page, path: string, data: unknown) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const result = await page.request.post(path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(result).toBeOK()
  return result.json()
}
async function login(page: Page) {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
}
async function fresh(page: Page) {
  await write(page, '/api/auth/register', {
    username: 'refine_' + randomUUID().slice(0, 8),
    displayName: '界面检查',
    password: 'Refinement2026!',
    confirmPassword: 'Refinement2026!',
  })
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
}

test('铃铛直接显示通知，按需筛选保留全部类别，矮窗口和大字仍能读完', async ({ page }, info) => {
  await login(page)
  const categories = {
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
  }
  await page.route('**/api/notifications/unread', (route) =>
    route.fulfill({ json: { total: 1230, categories } }),
  )
  await page.route('**/api/auth/security/events', (route) =>
    route.fulfill({
      json: {
        items: ['登录密码已修改', '新设备登录', '恢复码已更新', '找回邮箱已更换'].map(
          (title, index) => ({
            id: 100 - index,
            kind: 'SECURITY',
            title,
            body: title + '。' + '请确认是你本人操作。'.repeat(20),
            deviceName: 'Chrome',
            addressHint: '本地网络',
            alert: true,
            read: false,
            createdAt: '2026-11-27T07:00:00Z',
          }),
        ),
        nextCursor: 96,
      },
    }),
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  const panel = page.getByRole('region', { name: '通知预览', exact: true })
  const shortcuts = panel.getByRole('group', { name: '常用通知', exact: true })
  const category = panel.getByRole('combobox', { name: '通知分类', exact: true })
  const menu = page.getByRole('listbox', { name: '通知分类', exact: true })
  await expect(shortcuts.getByRole('button')).toHaveCount(3)
  await expect(category).toHaveCount(0)
  await expect(panel.locator('.security-preview li')).toHaveCount(2)
  await expect(panel.locator('.security-preview li h3')).toHaveText([
    '登录密码已修改',
    '新设备登录',
  ])
  await shortcuts.getByRole('button', { name: '筛选', exact: true }).click()
  await category.click()
  await expect(menu.getByRole('option')).toHaveCount(11)
  const names = await menu.getByRole('option').locator('div > span').allTextContents()
  for (const option of await menu.getByRole('option').all()) {
    expect(await option.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(panel).toBeVisible()
  await page.screenshot({ path: info.outputPath('bell-desktop.png') })
  await page.keyboard.press('Escape')
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.keyboard.press('Escape')
  for (const width of [1440, 768]) {
    await page.setViewportSize({ width, height: 430 })
    await page.getByRole('button', { name: '查看通知', exact: true }).click()
    await expect(panel).toBeVisible()
    const bounds = (await panel.boundingBox())!
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(430)
    await shortcuts.getByRole('button', { name: '筛选', exact: true }).click()
    for (const name of names) {
      await category.click()
      await menu.getByRole('option').filter({ hasText: name }).click()
      await expect(category).toBeInViewport()
      await expect(panel).toBeVisible()
      expect(await category.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    }
    await category.click()
    await menu.getByRole('option', { name: /^账号安全/ }).click()
    const all = panel.getByRole('link', { name: '查看全部安全记录', exact: true })
    await all.scrollIntoViewIfNeeded()
    await expect(all).toBeInViewport()
    await expect(panel.locator('.notification-preview-all')).toBeInViewport()
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath('bell-short-large-' + width + '.png') })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: '查看通知', exact: true })).toBeFocused()
  }
})

test('返回空间、顶栏和底栏在桌面与手机保持间距，通知带真实未读数', async ({ page }, info) => {
  await fresh(page)
  const categories = {
    comments: 123,
    mentions: 0,
    contributions: 0,
    activities: 0,
    items: 0,
    capsules: 0,
    occasions: 0,
    requests: 0,
    announcements: 0,
    security: 0,
    responses: 123,
  }
  await page.route('**/api/notifications/unread', (route) =>
    route.fulfill({ json: { total: 123, categories } }),
  )
  await page.goto('/drafts')
  for (const large of [false, true]) {
    if (large) {
      await openAccessibility(page)
      await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
      await page.keyboard.press('Escape')
    }
    for (const width of [320, 390, 430, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const back = page.getByRole('link', { name: '回到我的空间', exact: true })
      await expect(back).toBeVisible()
      expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect(
        await back.evaluate((node) => parseFloat(getComputedStyle(node).fontSize)),
      ).toBeGreaterThanOrEqual(14)
      const controls = page.locator(
        '.topbar .topbar-search-toggle:visible, .topbar .social-header-links > a:visible, .topbar > .topbar-actions > .accessibility-settings > summary, .topbar .app-utilities > summary, .topbar .notification-trigger',
      )
      const boxes = await Promise.all(
        (await controls.all()).map((control) => control.boundingBox()),
      )
      boxes.sort((a, b) => a!.x - b!.x)
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i]!
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(width)
        if (i) expect(box.x).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width + 1)
      }
      if (width <= 767) {
        const searchToggle = page.getByRole('button', { name: '展开搜索', exact: true })
        await expect(searchToggle).toBeVisible()
        await expect(page.locator('.topbar .search-box')).toBeHidden()
        await searchToggle.click()
        await expect(page.locator('.topbar .search-box')).toBeVisible()
        const search = (await page.locator('.topbar .search-box').boundingBox())!
        expect(search.y).toBeGreaterThanOrEqual(
          Math.max(...boxes.map((box) => box!.y + box!.height)) + 8,
        )
        await noOverflow(page)
        await page.getByRole('button', { name: '收起搜索', exact: true }).click()
        await expect(page.locator('.topbar .search-box')).toBeHidden()
      } else {
        const search = (await page.locator('.topbar .search-box').boundingBox())!
        if (width <= 1000)
          expect(search.y).toBeGreaterThanOrEqual(
            Math.max(...boxes.map((box) => box!.y + box!.height)) + 8,
          )
      }
      if (width <= 540) {
        const nav = page.getByRole('navigation', { name: '移动导航', exact: true })
        await expect(nav.locator(':scope > a, :scope > button')).toHaveCount(5)
        await expect(nav.locator('a[href="/notifications"]')).toHaveCount(0)
        const notification = page.getByRole('button', { name: '查看通知', exact: true })
        await expect(notification.locator('.notification-count')).toHaveText('99+')
        const navBoxes = await Promise.all(
          (await nav.locator(':scope > a, :scope > button').all()).map((control) =>
            control.boundingBox(),
          ),
        )
        for (let i = 0; i < navBoxes.length; i++) {
          expect(navBoxes[i]!.width).toBeGreaterThanOrEqual(44)
          expect(navBoxes[i]!.height).toBeGreaterThanOrEqual(44)
          if (i)
            expect(navBoxes[i]!.x).toBeGreaterThanOrEqual(
              navBoxes[i - 1]!.x + navBoxes[i - 1]!.width + 1,
            )
        }
        const styles = await nav.evaluate((element) => {
          const style = getComputedStyle(element)
          return { radius: style.borderRadius, bottom: style.bottom, background: style.backgroundColor }
        })
        const navBox = (await nav.boundingBox())!
        expect(styles.radius).toBe('0px')
        expect(styles.background).not.toBe('rgba(0, 0, 0, 0)')
        expect(navBox.x).toBeGreaterThanOrEqual(0)
        expect(navBox.x + navBox.width).toBeLessThanOrEqual(width)
      }
      await noOverflow(page)
      if (width === 1440 || width === 390 || width === 320)
        await page.screenshot({
          path: info.outputPath('navigation-' + width + (large ? '-large' : '') + '.png'),
        })
    }
  }
  await page.setViewportSize({ width: 390, height: 900 })
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  await expect(page).toHaveURL(/\/notifications\?tab=/)
  await expect(page.getByRole('heading', { name: '通知中心', exact: true })).toBeVisible()
  await expect(page.locator('.mobile-nav a[href="/notifications"]')).toHaveCount(0)
})

test.describe('手机触摸收藏夹表单', () => {
  test.use({ hasTouch: true, isMobile: true })
  test('取消不新增，窄屏和大字弹窗可填写并保存', async ({ page }, info) => {
    await fresh(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/saved')
    await openAccessibility(page)
    await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
    await page.keyboard.press('Escape')
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 })
      const count = (await (await page.request.get('/api/bookmark-folders')).json()).length
      const add = page.getByRole('button', { name: '新建收藏夹', exact: true })
      await add.tap()
      const dialog = page.getByRole('dialog', { name: '新建收藏夹', exact: true })
      await dialog.getByLabel('收藏夹名称', { exact: true }).fill('手机收藏 ' + width)
      for (const button of await dialog.locator('.bookmark-folder-modal-actions > button').all()) {
        await expect(button).toBeInViewport()
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      await noOverflow(page)
      await page.screenshot({ path: info.outputPath('folder-touch-large-' + width + '.png') })
      await dialog.getByRole('button', { name: '取消', exact: true }).tap()
      expect((await (await page.request.get('/api/bookmark-folders')).json()).length).toBe(count)
      await add.tap()
      await dialog.getByLabel('收藏夹名称', { exact: true }).fill('手机收藏 ' + width)
      await dialog.getByRole('button', { name: '保存收藏夹', exact: true }).tap()
      await expect(dialog).not.toBeVisible()
      await expect(page.getByRole('combobox', { name: '选择收藏夹', exact: true })).toHaveText(
        '全部收藏',
      )
      expect((await (await page.request.get('/api/bookmark-folders')).json()).length).toBe(
        count + 1,
      )
    }
  })
})

test('个人空间入口等高，退出按钮清楚可见，手机大字无挤压', async ({ page }, info) => {
  await fresh(page)
  await page.goto('/profile')
  for (const width of [1440, 768, 430, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    const shortcuts = page.getByRole('navigation', { name: '个人常用入口', exact: true })
    for (const path of ['/saved', '/drafts'])
      await expect(shortcuts.locator('a[href="' + path + '"]')).toBeVisible()
    const boxes = await Promise.all(
      (await shortcuts.getByRole('link').all()).map((link) => link.boundingBox()),
    )
    expect(
      Math.max(...boxes.map((box) => box!.height)) - Math.min(...boxes.map((box) => box!.height)),
    ).toBeLessThan(1)
    expect(new Set(boxes.map((box) => Math.round(box!.x))).size).toBe(2)
    await page.locator('.profile-tools-compact').evaluate(node => node.setAttribute('open', ''))
    for (const path of ['/relationships', '/mood-journals', '/security'])
      await expect(page.locator('.profile-tools-compact a[href="' + path + '"]')).toBeVisible()
    const logout = page.locator('.profile-logout-entry')
    await logout.scrollIntoViewIfNeeded()
    await expect(logout).toHaveText('退出登录')
    expect((await logout.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await noOverflow(page)
    if (width === 1440 || width === 390)
      await page.screenshot({ path: info.outputPath('profile-' + width + '.png') })
  }
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.keyboard.press('Escape')
  for (const width of [430, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    for (const link of await page.locator('.profile-primary-shortcuts > a').all()) {
      expect(await link.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    }
    await noOverflow(page)
  }
})

test('圈子置顶和选择组内位置反馈明确，取消不保存，大字手机可触摸选择', async ({ page }, info) => {
  await fresh(page)
  const circles = []
  for (const name of ['周末散步的小伙伴', '一起做饭的朋友们', '旅行照片一起留着'])
    circles.push(await write(page, '/api/circles', { name, description: '', coverKey: 'forest' }))
  await page.goto('/circles')
  for (const width of [1440, 430, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.getByRole('button', { name: '整理圈子', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '整理我的圈子', exact: true })
    await dialog.getByRole('button', { name: '置顶' + circles[2].name, exact: true }).click()
    const pinned = dialog.getByRole('region', { name: '置顶圈子', exact: true })
    await expect(pinned.locator('[data-organization-circle]')).toHaveCount(1)
    await expect(
      pinned.getByRole('button', { name: '已置顶，取消置顶' + circles[2].name, exact: true }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(dialog.locator('.organization-change')).toContainText('保存后生效')
    const select = dialog.getByRole('combobox', {
      name: circles[1].name + '在其他圈子中的位置',
      exact: true,
    })
    await select.click()
    await dialog.getByRole('option', { name: '第 1 位', exact: true }).click()
    await expect(
      dialog
        .getByRole('region', { name: '其他圈子', exact: true })
        .locator('[data-organization-circle]')
        .first(),
    ).toContainText(circles[1].name)
    await noOverflow(page)
    if (width === 1440 || width === 390)
      await page.screenshot({ path: info.outputPath('organizer-' + width + '.png') })
    await dialog.getByRole('button', { name: '取消', exact: true }).click()
    expect(
      (await (await page.request.get('/api/circles')).json()).every(
        (circle: { pinned: boolean }) => !circle.pinned,
      ),
    ).toBe(true)
  }
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.keyboard.press('Escape')
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.getByRole('button', { name: '整理圈子', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '整理我的圈子', exact: true })
    await expect(dialog.locator('[data-organization-circle]')).toHaveCount(3)
    for (const row of await dialog.locator('[data-organization-circle]').all())
      expect(await row.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await noOverflow(page)
    await dialog.getByRole('button', { name: '取消', exact: true }).click()
  }
})

for (const width of [1440, 390]) {
  test('管理公告自动续页与失败重试，返回顶部保留内容 ' + width, async ({ page }, info) => {
    await login(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height: 900 })
    let failed = false
    const requests: string[] = []
    const rows = Array.from({ length: 25 }, (_, index) => ({
      id: 100 - index,
      revision: 1,
      title: '管理公告 ' + (100 - index),
      body: '这是一条完整的管理公告。',
      summary: '公告续页检查',
      kind: 'UPDATE',
      status: 'PUBLISHED',
      occurredOn: '2026-11-27',
      publishedAt: '2026-11-27T07:00:00Z',
      updatedAt: '2026-11-27T07:00:00Z',
      historical: false,
    }))
    await page.route(/\/api\/admin\/announcements(?:\?|$)/, (route) => {
      const params = new URL(route.request().url()).searchParams
      const cursor = params.get('cursor') ?? '0'
      const status = params.get('status') ?? 'all'
      if (status === 'PUBLISHED') {
        requests.push(status + ':' + cursor)
        if (cursor === '12' && !failed) {
          failed = true
          return route.fulfill({ status: 500, json: { message: '续页暂时失败，请重试' } })
        }
      }
      const offset = Number(cursor)
      return route.fulfill({
        json: {
          items: rows.slice(offset, offset + 12),
          nextCursor: offset + 12 < rows.length ? offset + 12 : undefined,
        },
      })
    })
    await page.goto('/admin')
    await page.getByRole('combobox', { name: '管理公告状态', exact: true }).click()
    await page.getByRole('option', { name: '已发布', exact: true }).click()
    const entries = page.locator('[data-admin-announcement-id]')
    await expect(entries).toHaveCount(12)
    await expect(page.getByRole('button', { name: '更多管理公告', exact: true })).toHaveCount(0)
    const continuation = page.locator('.automatic-continuation')
    await continuation.scrollIntoViewIfNeeded()
    await expect(
      page.getByRole('region', { name: '公告管理', exact: true }).getByRole('alert'),
    ).toContainText('续页暂时失败')
    await expect(entries).toHaveCount(12)
    await page.getByRole('button', { name: '重试加载公告', exact: true }).click()
    await expect(entries).toHaveCount(24)
    await continuation.scrollIntoViewIfNeeded()
    await expect(entries).toHaveCount(25)
    expect(requests).toEqual(['PUBLISHED:0', 'PUBLISHED:12', 'PUBLISHED:12', 'PUBLISHED:24'])
    const back = page.getByRole('button', { name: '返回顶部', exact: true })
    await expect(back).toBeInViewport()
    if (width === 390) {
      const nav = (await page
        .getByRole('navigation', { name: '移动导航', exact: true })
        .boundingBox())!
      const button = (await back.boundingBox())!
      expect(button.y + button.height).toBeLessThan(nav.y)
    }
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath('admin-bottom-' + width + '.png') })
    await back.click()
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
    await expect(entries).toHaveCount(25)
    expect(
      (
        await new AxeBuilder({ page })
          .include('.admin-announcements')
          .withTags(['wcag2a', 'wcag2aa'])
          .analyze()
      ).violations,
    ).toEqual([])
  })
}
