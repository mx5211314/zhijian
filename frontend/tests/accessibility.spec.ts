import { openAccessibility } from './helpers/accessibility'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

async function login(page: Page) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  await expect(
    await page.request.post('/api/auth/login', {
      data: { username: 'demo', password: 'Between2026!' },
      headers: { [csrf.headerName]: csrf.token },
    }),
  ).toBeOK()
}
async function ready(page: Page, url = '/') {
  await page.goto(url)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function noOverflow(page: Page) {
  await page.evaluate(() => window.scrollTo({ left: 0, top: scrollY, behavior: 'instant' }))
  const overflow = await page.evaluate(() => ({
    url: location.pathname,
    viewport: document.documentElement.clientWidth,
    width: document.documentElement.scrollWidth,
    internal: [...document.querySelectorAll<HTMLElement>('body, body *')]
      .filter((e) => e.scrollWidth > e.clientWidth + 8 && e.getBoundingClientRect().width > 0)
      .slice(-20)
      .map((e) => ({
        tag: e.tagName,
        cls: e.className,
        width: e.clientWidth,
        scroll: e.scrollWidth,
        overflow: getComputedStyle(e).overflowX,
        visibility: getComputedStyle(e).visibility,
        text: e.textContent?.slice(0, 70),
      })),
    offenders: [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((e) => {
        const r = e.getBoundingClientRect()
        return (
          r.width &&
          r.right > document.documentElement.clientWidth + 2 &&
          getComputedStyle(e).visibility !== 'hidden'
        )
      })
      .slice(-12)
      .map((e) => ({
        tag: e.tagName,
        cls: e.className,
        text: e.textContent?.slice(0, 55),
        right: e.getBoundingClientRect().right,
        width: e.getBoundingClientRect().width,
        scrollWidth: e.scrollWidth,
        position: getComputedStyle(e).position,
      })),
  }))
  expect(overflow.width, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.viewport + 1)
}

test('匿名页面在 320px 保留纵向滚动条时不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  for (const url of ['/login', '/register', '/recover']) {
    await ready(page, url)
    await page.addStyleTag({
      content: 'html { overflow-y: scroll; scrollbar-gutter: stable; } body { min-height: 120vh; }',
    })
    await noOverflow(page)
    await openAccessibility(page)
    await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
    await page.getByRole('checkbox', { name: /高对比度/ }).check()
    await noOverflow(page)
    await page.keyboard.press('Escape')
  }
})

test('登录页键盘跳到正文、打开易用设置并保存显示偏好', async ({ page }) => {
  await ready(page, '/login')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: '跳到主要内容' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
  const trigger = page.getByLabel('打开易用设置', { exact: true })
  await trigger.focus()
  await trigger.press('Enter')
  await page.keyboard.press('Tab')
  const large = page.getByRole('checkbox', { name: /大字和大按钮/ })
  await expect(large).toBeFocused()
  await page.keyboard.press('Space')
  await page.getByRole('checkbox', { name: /减少动态效果/ }).check()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-accessibility-large-text', '')
  await expect(page.locator('html')).toHaveAttribute('data-accessibility-reduced-motion', '')
  expect(
    await page
      .getByLabel('账号', { exact: true })
      .evaluate((e) => parseFloat(getComputedStyle(e).fontSize)),
  ).toBeGreaterThanOrEqual(18)
})

test('弹窗纯键盘进入、正反向环回及关闭返回原按钮', async ({ page }) => {
  await login(page)
  await ready(page, '/circles')
  const trigger = page.getByRole('button', { name: '新建圈子', exact: true })
  await trigger.focus()
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: '建一个属于你们的圈子' })
  await expect(dialog).toBeVisible()
  const close = dialog.getByRole('button', { name: '关闭', exact: true })
  await expect(close).toBeFocused()
  await close.press('Shift+Tab')
  expect(await dialog.evaluate((e) => e.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('嵌套照片弹窗关闭后逐层恢复到原按钮', async ({ page }) => {
  await login(page)
  await ready(page)
  // 示例库首条可能是其他页面刚发的纯文字，选择确实能打开嵌套照片的记录。
  const post = page.locator('.post-card:has(.post-images) .post-title').first()
  await post.focus()
  await post.press('Enter')
  const detail = page.locator('dialog[open]').first()
  await expect(detail.locator('.story-photo-thumb').first()).toBeVisible()
  const photo = detail.locator('.story-photo-thumb').first()
  await photo.focus()
  await photo.press('Enter')
  const viewer = page.getByRole('dialog', { name: '照片大图', exact: true })
  await expect(viewer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()
  await expect(photo).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(detail).toBeHidden()
  await expect(post).toBeFocused()
})

test('加载与错误提示提供明确的读屏状态', async ({ page }) => {
  await login(page)
  let release!: () => void
  const gate = new Promise<void>((done) => {
    release = done
  })
  await page.route('**/api/posts?**', async (route) => {
    await gate
    await route.fulfill({ status: 503, json: { message: '可访问性测试：记录暂时不可用' } })
  })
  await ready(page)
  const status = page.getByRole('status', { name: '正在读取记录', exact: true })
  await expect(status).toBeVisible()
  await expect(status).toHaveAttribute('aria-busy', 'true')
  release()
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: /暂时不可用|稍后|记录/ })
      .first(),
  ).toBeVisible()
  await expect(status).toBeHidden()
})

test('高对比度模式保持主按钮文字、边框和焦点可见', async ({ page }) => {
  await login(page)
  await ready(page, '/circles')
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /高对比度/ }).check()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '新建圈子', exact: true }).click()
  const button = page
    .getByRole('dialog', { name: '建一个属于你们的圈子' })
    .locator('.button-primary')
    .first()
  await expect(button).toBeVisible()
  const result = await button.evaluate((e) => {
    const s = getComputedStyle(e)
    return {
      fg: s.color,
      bg: s.backgroundColor,
      child: e.querySelector('span') ? getComputedStyle(e.querySelector('span')!).color : s.color,
    }
  })
  expect(result.fg).toBe('rgb(255, 255, 255)')
  expect(result.child).toBe(result.fg)
  expect(result.bg).toBe('rgb(129, 48, 30)')
})

test('深色模式在设置、登录页和小屏下生效并保存', async ({ page }) => {
  await ready(page, '/login')
  await openAccessibility(page)
  const darkMode = page.getByRole('checkbox', { name: /深色模式/ })
  await darkMode.check()
  await expect(page.locator('html')).toHaveAttribute('data-between-dark', '')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1b211c')

  const colors = await page.evaluate(() => ({
    page: getComputedStyle(document.body).backgroundColor,
    surface: getComputedStyle(document.documentElement).getPropertyValue('--theme-surface').trim(),
    login: getComputedStyle(document.querySelector('.login-panel')!).backgroundColor,
  }))
  expect(colors.page).toBe('rgb(27, 33, 28)')
  expect(colors.surface).toBe('#222a23')
  expect(colors.login).toBe('rgba(0, 0, 0, 0)')

  await page.keyboard.press('Escape')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-between-dark', '')
    await noOverflow(page)
    await openAccessibility(page)
    await expect(page.getByRole('checkbox', { name: /深色模式/ })).toBeChecked()
    await noOverflow(page)
    await page.keyboard.press('Escape')
  }
  await openAccessibility(page)
  await expect(page.getByRole('checkbox', { name: /深色模式/ })).toBeChecked()
  await page.getByRole('checkbox', { name: /深色模式/ }).uncheck()
  await expect(page.locator('html')).not.toHaveAttribute('data-between-dark', '')
})

test('系统与手动减少动态均停止循环动画及平滑滚动', async ({ page }) => {
  await ready(page, '/login')
  await page.evaluate(() => {
    const el = document.createElement('i')
    el.id = 'motion-probe'
    el.style.cssText = 'animation: spin 5s infinite; transition: all 2s; scroll-behavior: smooth'
    document.body.append(el)
  })
  for (const mode of ['system', 'device'] as const) {
    await page.emulateMedia({ reducedMotion: mode === 'system' ? 'reduce' : 'no-preference' })
    await page.evaluate(
      (value) =>
        document.documentElement.toggleAttribute('data-accessibility-reduced-motion', value),
      mode === 'device',
    )
    const s = await page.locator('#motion-probe').evaluate((e) => {
      const c = getComputedStyle(e)
      return {
        duration: parseFloat(c.animationDuration),
        iterations: c.animationIterationCount,
        scroll: c.scrollBehavior,
      }
    })
    expect(s.duration).toBeLessThanOrEqual(0.001)
    expect(s.iterations).toBe('1')
    expect(s.scroll).toBe('auto')
  }
})

test('320px 极窄屏、系统 200% 字号与组合显示模式不横向溢出', async ({ page }) => {
  await login(page)
  await page.setViewportSize({ width: 320, height: 780 })
  for (const url of ['/', '/circles', '/profile', '/notifications', '/drafts', '/security']) {
    await ready(page, url)
    await noOverflow(page)
  }
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.getByRole('checkbox', { name: /高对比度/ }).check()
  await noOverflow(page)
  await page.keyboard.press('Escape')
  for (const url of ['/', '/circles', '/profile', '/notifications', '/drafts', '/security']) {
    await expect(page.getByRole('navigation', { name: '主导航', exact: true })).toBeVisible()
    await page.evaluate((url) => {
      history.pushState({}, '', url)
      dispatchEvent(new PopStateEvent('popstate'))
    }, url)
    await expect(page).toHaveURL(new RegExp(url === '/' ? '[/]$' : url + '$'))
    await expect(page.locator('main').first()).toBeVisible()
    await page.waitForTimeout(350)
    await noOverflow(page)
  }
  await ready(page, '/login')
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  await noOverflow(page)
})

test('主要页面、登录及设置面板通过 axe 检查并保留图片替代文本', async ({ page }) => {
  await ready(page, '/login')
  await expect(page.locator('img:not([alt])')).toHaveCount(0)
  const loginScan = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(
    loginScan.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
  ).toEqual([])
  await login(page)
  for (const url of ['/', '/circles', '/profile', '/notifications', '/drafts']) {
    await ready(page, url)
    await page.waitForTimeout(500)
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(
      result.violations.map((v) => ({
        route: url,
        id: v.id,
        nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
      })),
    ).toEqual([])
    await expect(page.locator('img:not([alt])')).toHaveCount(0)
  }
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /高对比度/ }).check()
  const settings = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(
    settings.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
  ).toEqual([])
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(page.getByRole('checkbox', { name: /高对比度/ })).toBeVisible()
})
