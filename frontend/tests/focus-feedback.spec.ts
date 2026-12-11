import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { openAccessibility } from './helpers/accessibility'

const widths = [320, 390, 430, 1440]
async function write(page: Page, path: string, data: unknown) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const result = await page.request.post('/api' + path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(result).toBeOK()
  return result.json()
}
async function login(page: Page) {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page, '/auth/login', { username: 'demo', password: 'Between2026!' })
}
async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true)
}
async function hit(page: Page, selector: string) {
  for (const element of await page.locator(selector).all()) {
    await expect(element).toBeVisible()
    const box = (await element.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(await element.evaluate(node => { const r = node.getBoundingClientRect(); const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return target === node || node.contains(target) })).toBe(true)
  }
}

test('四档导航具名且手机只有五项，唯一通知计数保持可达，支持大字与安全区', async ({ page }, info) => {
  await login(page)
  await page.route('**/api/notifications/unread', route => route.fulfill({ json: { total: 123, categories: { security: 123 } } }))
  const measurements = []
  for (const large of [false, true]) {
    for (const width of [...widths, 640, 768]) {
      await page.setViewportSize({ width, height: 900 })
      await ready(page, '/profile')
      const trigger = page.getByRole('button', { name: '查看通知', exact: true })
      await expect(trigger).toContainText('通知')
      await expect(page.locator('.topbar .notification-count')).toHaveText('99+')
      await expect(page.locator('.topbar .social-header-links a').first()).toContainText('私信')
      await noOverflow(page)
      await hit(page, '.topbar .social-header-links a:visible, .topbar .notification-trigger, .topbar .app-utilities > summary, .topbar > .topbar-actions > .accessibility-settings > summary')
      if (width < 768) {
        const nav = page.getByRole('navigation', { name: '移动导航', exact: true })
        await expect(nav.locator(':scope > a, :scope > button')).toHaveCount(5)
        await expect(nav.locator('a[href="/notifications"]')).toHaveCount(0)
        expect(await nav.locator('.mobile-nav-label').allTextContents()).toEqual(['日常', '圈子', '发布', '回忆', '我的'])
        await expect(nav).toHaveCSS('border-radius', '0px')
        await expect(nav).toHaveCSS('box-shadow', 'none')
        await hit(page, '.mobile-nav > a, .mobile-nav > button')
        await expect(nav.getByRole('link', { name: '我的', exact: true })).toHaveAttribute('aria-current', 'page')
      }
      measurements.push({ width, large, topbar: await page.locator('.topbar').boundingBox(), nav: await page.locator('.mobile-nav').boundingBox() })
      if (!large && [390, 1440].includes(width)) await page.screenshot({ path: info.outputPath('profile-' + width + '.png') })
    }
    if (!large) {
      await openAccessibility(page)
      await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
      await page.getByRole('checkbox', { name: /高对比度/ }).check()
      await page.keyboard.press('Escape')
    }
  }
  await page.setViewportSize({ width: 390, height: 900 })
  await page.locator('.mobile-nav').evaluate(node => { (node as HTMLElement).style.paddingBottom = '43px' })
  await expect.poll(() => page.evaluate(() => Math.abs(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mobile-nav-height')) - document.querySelector('.mobile-nav')!.getBoundingClientRect().height))).toBeLessThan(2)
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  await expect(page).toHaveURL(/notifications/)
  await expect(page.getByRole('heading', { name: '通知中心', exact: true })).toBeVisible()
  await info.attach('导航尺寸', { body: JSON.stringify(measurements), contentType: 'application/json' })
})

test('更多入口支持键盘、嵌套 Escape、点外与路由关闭，发布仍可用', async ({ page }) => {
  await login(page)
  await page.setViewportSize({ width: 320, height: 820 })
  await ready(page, '/')
  const more = page.getByLabel('更多功能', { exact: true })
  await more.focus()
  await page.keyboard.press('Enter')
  const discover = page.getByRole('link', { name: '发现公开分享', exact: true })
  await expect(discover).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.locator('.app-utilities-panel').getByRole('link', { name: '我的收藏', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('.app-utilities-panel').getByRole('link', { name: '我的草稿', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(discover).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('.app-utilities-panel').getByRole('link', { name: '反馈与帮助', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  const access = page.getByLabel('打开易用设置', { exact: true })
  await expect(access).toBeFocused()
  await page.keyboard.press('Enter')
  const panel = page.getByRole('region', { name: '长辈与易用模式', exact: true })
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(access).toBeFocused()
  await expect(discover).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
  await expect(discover).toBeHidden()
  await more.click()
  await page.locator('.topbar-title').click()
  await expect(discover).toBeHidden()
  await more.click()
  await discover.click()
  await expect(page).toHaveURL(/discover$/)
  await expect(page.locator('.app-utilities')).not.toHaveAttribute('open', '')
  await page.getByRole('button', { name: '记一件小事', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '记一件小事', exact: true })).toBeVisible()
  await expect(page.locator('.mobile-nav')).toBeHidden()
})

test('身份信息紧凑连贯，资料操作去边框且真实记录提前，自定义照片保留', async ({ page }, info) => {
  await login(page)
  const user = await (await page.request.get('/api/auth/me')).json()
  await page.route('**/api/auth/me', route => route.fulfill({ json: { ...user, displayName: '和朋友走过很多地方的人', bio: '把今天遇到的阳光和朋友写进生活。\n这段介绍属于我自己。' } }))
  const measurements = []
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    await ready(page, '/profile')
    await expect(page.locator('.profile-bio')).toContainText('这段介绍属于我自己。')
    await expect(page.locator('.personal-cover-kicker, .profile-overline')).toHaveCount(0)
    const { avatar, name } = await page.evaluate(() => ({
      avatar: document.querySelector('.profile-avatar-button')!.getBoundingClientRect().toJSON(),
      name: document.querySelector('.profile-introduction')!.getBoundingClientRect().toJSON(),
    }))
    expect(name.x).toBeGreaterThanOrEqual(avatar.x + avatar.width)
    expect(Math.max(name.y, avatar.y)).toBeLessThan(Math.min(name.y + name.height, avatar.y + avatar.height))
    for (const selector of ['.profile-home-card', '.profile-primary-shortcuts a', '.profile-header-actions button', '.account-security-notice']) {
      for (const element of await page.locator(selector).all()) {
        await expect(element).toHaveCSS('box-shadow', 'none')
        await expect(element).toHaveCSS('border-left-width', '0px')
      }
    }
    await expect(page.locator('.profile-header-actions .button-primary')).toHaveCount(0)
    const post = page.getByRole('region', { name: '个人记录列表', exact: true }).locator('.post-card').first()
    await expect(post).toBeVisible()
    if (width < 768) expect((await post.boundingBox())!.y).toBeLessThan(880)
    await noOverflow(page)
    measurements.push({ width, firstPost: await post.boundingBox() })
    if ([390, 1440].includes(width)) await page.screenshot({ path: info.outputPath('identity-' + width + '.png') })
  }
  await page.setViewportSize({ width: 390, height: 900 })
  await page.getByRole('button', { name: '编辑资料', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '编辑个人资料', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '空间设置', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.route('**/api/auth/me', route => route.fulfill({ json: { ...user, profileCoverUrl: '/images/forest.jpg', profileCoverPosition: 25 } }))
  await ready(page, '/profile')
  await expect(page.locator('.profile-home-card')).toHaveClass(/profile-custom-cover/)
  expect((await page.locator('.personal-profile-cover').boundingBox())!.height).toBeGreaterThanOrEqual(120)
  await expect(page.getByAltText('个人空间的自定义封面')).toHaveJSProperty('complete', true)
  expect(await page.getByAltText('个人空间的自定义封面').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(result.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }))).toEqual([])
  await info.attach('个人内容位置', { body: JSON.stringify(measurements), contentType: 'application/json' })
})

test('新用户只有一个起步主动作，发布首条私密记录后由真实内容接管', async ({ page }, info) => {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page, '/auth/register', { username: 'focus_' + randomUUID().slice(0, 8), displayName: '新的生活记录', password: 'Focus2026!', confirmPassword: 'Focus2026!' })
  await page.route('**/api/auth/security/summary', route => route.fulfill({ json: { unreadCount: 0, alerts: [] } }))
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    await ready(page, '/profile?welcome=1')
    await expect(page.locator('.stable-record-list .empty-state')).toBeVisible()
    await expect(page.locator('main .button-primary')).toHaveCount(1)
    await expect(page.locator('.profile-bio')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '写第一条私密记录', exact: true })).toBeInViewport()
    await noOverflow(page)
    if (width === 390) await page.screenshot({ path: info.outputPath('empty-profile-390.png') })
  }
  await page.setViewportSize({ width: 390, height: 900 })
  await ready(page, '/')
  await expect(page.locator('.hero.home-hero img')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '写下第一件', exact: true })).toBeInViewport()
  const body = '今天的第一条记录：和朋友散步，拍下树叶上的阳光。'
  await write(page, '/posts', { kind: 'NOTE', visibility: 'SELF', title: '我的第一天', body, timeLabel: '', location: '', linkUrl: '', mediaIds: [] })
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    await ready(page, '/profile')
    await expect(page.locator('.post-card').first()).toContainText(body)
    await expect(page.locator('.stable-record-list .empty-state')).toHaveCount(0)
    if (width < 768) expect((await page.locator('.post-card').first().boundingBox())!.y).toBeLessThan(750)
    await noOverflow(page)
  }
})
