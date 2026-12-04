import { selectOption } from './helpers/select-option'
import { expect, test, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function csrf(request: APIRequestContext) {
  const response = await request.get('/api/auth/csrf')
  expect(response).toBeOK()
  return response.json() as Promise<{ token: string; headerName: string }>
}

async function login(request: APIRequestContext, username: string, password: string) {
  const token = await csrf(request)
  const response = await request.post('/api/auth/login', {
    headers: { [token.headerName]: token.token },
    data: { username, password },
  })
  expect(response).toBeOK()
}

test('反馈提交、图片、状态、站长回复与用户补充闭环', async ({ page, browser, baseURL }, testInfo) => {
  const registrationToken = await csrf(page.request)
  const registration = await page.request.post('/api/auth/register', {
    headers: { [registrationToken.headerName]: registrationToken.token },
    data: {
      username: 'feedback_' + Date.now(),
      password: 'FeedbackTest2026!',
      confirmPassword: 'FeedbackTest2026!',
      displayName: '反馈测试用户',
      invitation: null,
    },
  })
  expect(registration).toBeOK()
  await page.goto('/feedback')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByRole('heading', { name: '意见反馈', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  const description = '反馈闭环验收 ' + Date.now()
  await selectOption(page.getByLabel('反馈类别'), 'UPLOAD_FAILURE')
  await page.getByLabel('问题描述').fill(description)
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const context = canvas.getContext('2d')!
    context.fillStyle = '#6c8d68'
    context.fillRect(0, 0, 8, 8)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  await page.locator('input[type="file"]').setInputFiles({
    name: 'feedback.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
  })
  await expect(page.getByAltText('待提交的截图预览')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('feedback-desktop.png'), fullPage: true })
  await page.getByRole('button', { name: '提交反馈', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '上传失败' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toBeFocused()
  await expect(dialog.getByText(description, { exact: true })).toBeVisible()
  await expect(dialog.locator('.feedback-status-pending')).toBeVisible()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下载附上的截图' }).click()
  expect((await download).suggestedFilename()).toMatch(/^feedback-\d+\.jpg$/)

  await dialog.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByLabel('继续补充')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: '返回反馈列表' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  const row = page.locator('[data-feedback-id]')
  await expect(row).toBeFocused()
  await row.click()
  await expect(dialog).toBeVisible()

  const admin = await browser.newContext({ baseURL })
  try {
    const adminPage = await admin.newPage()
    await login(adminPage.request, 'demo', 'Between2026!')
    await adminPage.goto('/admin/feedback')
    const card = adminPage.locator('.admin-feedback-item').filter({ hasText: description })
    await expect(card).toBeVisible()
    await card.getByRole('button').click()
    const detail = adminPage.locator('.admin-feedback-detail')
    const screenshot = detail.getByAltText('用户反馈截图')
    await expect(screenshot).toBeVisible()
    await expect(screenshot).toHaveJSProperty('naturalWidth', 8)
    await selectOption(card.getByLabel('处理状态'), 'RESOLVED')
    await expect(detail.getByText('已解决')).toBeVisible()
    const reply = '站长回复：问题已定位并处理。'
    await detail.getByLabel('站长回复').fill(reply)
    await detail.getByRole('button', { name: '发送回复' }).click()
    await expect(detail.getByText(reply, { exact: true })).toBeVisible()
    for (const width of [320, 390, 430, 1440]) {
      await adminPage.setViewportSize({ width, height: 900 })
      expect(await adminPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }

    await page.reload()
    await expect(dialog.getByText(reply, { exact: true })).toBeVisible()
    await expect(dialog.locator('.feedback-status-resolved')).toBeVisible()
    await dialog.getByLabel('继续补充').fill('补充复现步骤')
    await dialog.getByRole('button', { name: '发送补充' }).click()
    await expect(dialog.getByText('补充复现步骤', { exact: true })).toBeVisible()
    await expect(dialog.locator('.feedback-status-pending')).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const bounds = await dialog.boundingBox()
    expect(bounds!.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(391)
    await page.screenshot({ path: testInfo.outputPath('feedback-mobile-thread.png'), fullPage: true })
    expect((await new AxeBuilder({ page }).include('.feedback-detail-panel').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([])
    await page.goto('/admin/feedback')
    await expect(page).toHaveURL(/\/profile\?adminDenied=1$/)
  } finally {
    await admin.close()
  }
})

test('非演示模式下匿名访问反馈页会转到登录页', async ({ page }) => {
  await page.route('**/api/auth/config', route => route.fulfill({ json: { demo: false, registrationMode: 'OPEN' } }))
  await page.goto('/feedback')
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await expect(page.locator('.feedback-page')).toHaveCount(0)
})
