import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('h1').first()).toBeVisible()
  await expect.poll(() => page.locator('[aria-busy="true"]:visible').count()).toBe(0)
}
async function overflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => innerWidth),
  )
}

test('柿红品牌贯穿开放通知分类，手机横向导航与四个账号工具均可点击', async ({ page }, info) => {
  await ready(page, '/notifications?tab=responses')
  const cards = page.getByRole('group', { name: '通知分类', exact: true })
  for (const width of [320, 390, 430, 768, 900, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await overflow(page)
    await expect(cards.locator(':scope > button')).toHaveCount(3)
    const colors = await cards.locator(':scope > button.selected').evaluate((element) => {
      const style = getComputedStyle(element)
      return {
        color: style.color,
        background: style.backgroundColor,
        border: style.borderTopColor,
        height: element.getBoundingClientRect().height,
      }
    })
    expect(colors.color).toBe('rgb(169, 72, 52)')
    expect(colors.background).toBe('rgba(0, 0, 0, 0)')
    await expect(page.locator('.gallery-primary > a')).toHaveCount(4)
    await expect(page.locator('.sidebar, .mobile-nav')).toHaveCount(0)
    if (width < 768) {
      const brand = page.locator('.gallery-brand')
      await expect(brand).toBeVisible()
      expect(
        await brand.locator('span').evaluate((element) => element.getBoundingClientRect().height),
      ).toBeLessThan(44)
      const header = page.locator('.topbar')
      for (const selector of [
        '.topbar-search-toggle',
        '.gallery-account-menu > summary',
        '.notification-trigger',
        '.app-utilities > summary',
      ]) {
        const measurements = await header.locator(selector).evaluate((element) => {
          const r = element.getBoundingClientRect()
          return { width: r.width, height: r.height, right: r.right }
        })
        expect(measurements.width).toBeGreaterThanOrEqual(44)
        expect(measurements.height).toBeGreaterThanOrEqual(44)
        expect(measurements.right).toBeLessThanOrEqual(width)
      }
    }
    if (width === 390 || width === 1440)
      await page.screenshot({ path: info.outputPath('notifications-' + width + '.png') })
  }
  await cards.getByRole('button', { name: /^账号安全/ }).click()
  await expect(page).toHaveURL(/tab=security/)
  await cards.getByRole('button', { name: /^朋友互动/ }).click()
  await expect(page).toHaveURL(/tab=responses/)
})

test('通知、工具和弹窗在深色高对比大字下可读，菜单按 Escape 收起', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await ready(page, '/notifications?tab=responses')
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-between-dark', '')
    document.documentElement.setAttribute('data-accessibility-high-contrast', 'true')
    document.documentElement.setAttribute('data-accessibility-large-text', 'true')
  })
  await overflow(page)
  const audit = await new AxeBuilder({ page })
    .include('.notifications-workspace')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(audit.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual(
    [],
  )
  await page.getByLabel('更多功能', { exact: true }).click()
  const panel = page.locator('.app-utilities-panel')
  await expect(panel.getByRole('link', { name: '时间胶囊', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await page.getByRole('button', { name: '提醒设置', exact: true }).click()
  const modal = page.getByRole('dialog')
  await expect(modal).toBeVisible()
  await overflow(page)
  expect(await modal.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
    true,
  )
})

test('更多菜单内的易用设置可完整滚动，Escape 逐层收起并归还焦点', async ({ page }) => {
  await ready(page, '/notifications?tab=responses')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 700 })
    const more = page.getByLabel('更多功能', { exact: true })
    await more.click()
    const panel = page.locator('.app-utilities-panel')
    const settings = panel.getByLabel('打开易用设置', { exact: true })
    await settings.click()
    const mode = panel.getByRole('region', { name: '长辈与易用模式', exact: true })
    await expect(mode).toBeVisible()
    for (const control of await mode.getByRole('checkbox').all()) {
      await control.scrollIntoViewIfNeeded()
      const fit = await control.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const menu = element.closest('.app-utilities-panel')!.getBoundingClientRect()
        return (
          box.top >= menu.top &&
          box.bottom <= menu.bottom &&
          box.left >= menu.left &&
          box.right <= menu.right
        )
      })
      expect(fit).toBe(true)
    }
    await overflow(page)
    await page.keyboard.press('Escape')
    await expect(mode).toBeHidden()
    await expect(settings).toBeFocused()
    await expect(panel).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(more).toBeFocused()
  }
})
