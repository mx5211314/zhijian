import { test, expect, type Page } from '@playwright/test'
import { openAccessibility } from './helpers/accessibility'

test.beforeEach(async ({ page }) => {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const login = await page.request.post('/api/auth/login', {
    data: { username: 'demo', password: 'Between2026!' },
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(login).toBeOK()
  await page.goto('/')
  await expect(page.getByLabel('更多功能', { exact: true })).toBeVisible()
})

function settings(page: Page) {
  return {
    trigger: page.getByLabel('打开易用设置', { exact: true }),
    panel: page.getByRole('region', { name: '长辈与易用模式', exact: true }),
  }
}

test('桌面点击外部关闭，内部设置保留展开与保存，Esc 返回入口焦点', async ({ page }) => {
  const { trigger, panel } = settings(page)
  await openAccessibility(page)
  await expect(panel).toBeVisible()
  const contrast = panel.getByRole('checkbox', { name: /高对比度/ })
  await contrast.check()
  await expect(panel).toBeVisible()
  await expect(contrast).toBeChecked()
  await expect(panel).toContainText('偏好保存在此设备。')
  await page.locator('.topbar-title').click()
  await expect(panel).toBeHidden()
  await openAccessibility(page)
  await expect(contrast).toBeChecked()
  await contrast.uncheck()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await expect(panel).toBeVisible()
  await openAccessibility(page)
  await expect(panel).toBeHidden()
})

test('与通知交替打开只显示一个面板，点击通知外部可以关闭', async ({ page }) => {
  const { panel } = settings(page)
  const bell = page.getByRole('button', { name: '查看通知', exact: true })
  const notices = page.locator('#notification-preview-panel')
  await openAccessibility(page)
  await expect(panel).toBeVisible()
  await bell.click()
  await expect(panel).toBeHidden()
  await expect(notices).toBeVisible()
  await openAccessibility(page)
  await expect(notices).toBeHidden()
  await expect(panel).toBeVisible()
  await bell.click()
  await expect(panel).toBeHidden()
  await expect(notices).toBeVisible()
  await page.locator('.topbar-title').click()
  await expect(notices).toBeHidden()
})

test('路由切换收起易用设置，设备偏好保持', async ({ page }) => {
  const { panel } = settings(page)
  await openAccessibility(page)
  await panel.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  // 从地址历史触发路由切换，不先用外部点击关闭面板。
  await page.evaluate(() => {
    history.pushState({}, '', '/profile')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page).toHaveURL(/[/]profile$/)
  await expect(panel).toBeHidden()
  await openAccessibility(page)
  await expect(panel.getByRole('checkbox', { name: /大字和大按钮/ })).toBeChecked()
})

test('手机触摸外部收起，点击内部选项不收起', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  try {
    const page = await context.newPage()
    const csrf = await (await page.request.get('/api/auth/csrf')).json()
    await expect(
      await page.request.post('/api/auth/login', {
        data: { username: 'demo', password: 'Between2026!' },
        headers: { [csrf.headerName]: csrf.token },
      }),
    ).toBeOK()
    await page.goto('/')
    const { panel } = settings(page)
    await openAccessibility(page)
    await expect(panel).toBeVisible()
    await panel.getByRole('checkbox', { name: /高对比度/ }).tap()
    await expect(panel).toBeVisible()
    await page.locator('.topbar-title').tap()
    await expect(panel).toBeHidden()
    await openAccessibility(page)
    await expect(panel).toBeVisible()
    await page.getByRole('button', { name: '查看通知', exact: true }).tap()
    await expect(page).toHaveURL(/notifications/)
    await expect(panel).toBeHidden()
  } finally {
    await context.close()
  }
})
