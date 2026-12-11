import { test, expect, type Locator } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function confirmGeneration(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: '生成新的恢复码', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '生成新的恢复码？', exact: true })
    .getByRole('button', { name: '生成新恢复码', exact: true })
    .click()
}

async function expectFieldError(field: Locator, message: string) {
  await expect(field).toBeFocused()
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toHaveAccessibleDescription(message)
  const error = field.locator('xpath=ancestor::label').getByRole('alert')
  await expect(error).toHaveText(message)
  await expect(error).toBeInViewport()
  const spacing = await field.evaluate((element) => {
    const input = element.getBoundingClientRect()
    const error = element.closest('label')!.querySelector('[role="alert"]')!.getBoundingClientRect()
    return error.top - input.bottom
  })
  expect(spacing).toBeGreaterThanOrEqual(0)
  expect(spacing).toBeLessThan(20)
}

test.beforeEach(async ({ page, baseURL }) => {
  expect(['http://127.0.0.1:5174', 'http://127.0.0.1:5217']).toContain(baseURL)
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await page.goto('/security')
  await expect(page.getByRole('region', { name: '一次性恢复码', exact: true })).toBeVisible()
})

for (const width of [1280, 390]) {
  test(
    width + 'px 密码错误贴近对应输入框，聚焦、改正与各操作互不串提示',
    async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 760 })
      const recovery = page.getByRole('region', { name: '一次性恢复码', exact: true })
      const codePassword = recovery.getByLabel('确认当前密码以生成恢复码', { exact: true })
      await codePassword.fill('WrongCurrent2026!')
      await confirmGeneration(page)
      await expectFieldError(codePassword, '当前密码不正确')
      await expect(
        recovery.getByRole('button', { name: '生成新的恢复码', exact: true }),
      ).toBeInViewport()
      expect(
        await page
          .getByRole('alert')
          .filter({ hasText: /^当前密码不正确$/ })
          .count(),
      ).toBe(1)
      await recovery.screenshot({
        path: testInfo.outputPath('recovery-inline-error-' + width + '.png'),
      })
      await codePassword.fill('Between2026!')
      await expect(codePassword).not.toHaveAttribute('aria-invalid', 'true')
      await expect(recovery.getByRole('alert').filter({ hasText: /^当前密码不正确$/ })).toHaveCount(
        0,
      )

      const change = page.getByRole('region', { name: /^登录账号 ·/ })
      const current = change.getByLabel('当前密码', { exact: true })
      await current.fill('WrongCurrent2026!')
      await change.getByLabel('新密码', { exact: true }).fill('NewPassword2026!')
      await change.getByLabel('确认新密码', { exact: true }).fill('NewPassword2026!')
      await change.getByRole('button', { name: '更新密码并重新登录', exact: true }).click()
      await expectFieldError(current, '当前密码不正确')
      await current.fill('Between2026!')
      const repeated = change.getByLabel('确认新密码', { exact: true })
      await repeated.fill('DifferentPassword2026!')
      await change.getByRole('button', { name: '更新密码并重新登录', exact: true }).click()
      await expectFieldError(repeated, '两次输入的密码不一致')
      await change.getByLabel('新密码', { exact: true }).fill('DifferentPassword2026!')
      await expect(repeated).not.toHaveAttribute('aria-invalid', 'true')

      const logout = page.getByRole('region', { name: '退出所有登录', exact: true })
      const logoutPassword = logout.getByLabel('确认当前密码以退出全部登录', { exact: true })
      await logoutPassword.fill('WrongCurrent2026!')
      await logout.getByRole('button', { name: '退出所有设备', exact: true }).click()
      await expectFieldError(logoutPassword, '当前密码不正确')
      await expect(change.getByRole('alert')).toHaveCount(0)
      await expect(recovery.getByRole('alert').filter({ hasText: /^当前密码不正确$/ })).toHaveCount(
        0,
      )
      const audit = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
      expect(audit.violations).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
    },
  )
}

test('服务故障就在当前表单显示，重试可以真正生成恢复码', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  const recovery = page.getByRole('region', { name: '一次性恢复码', exact: true })
  const password = recovery.getByLabel('确认当前密码以生成恢复码', { exact: true })
  await password.fill('Between2026!')
  let requests = 0
  await page.route('**/api/auth/recovery-codes', async (route) => {
    requests++
    if (requests === 1)
      await route.fulfill({ status: 503, contentType: 'text/plain', body: 'Service unavailable' })
    else await route.continue()
  })
  await confirmGeneration(page)
  const error = recovery.locator('form').getByRole('alert')
  await expect(error).toContainText('连接暂时不稳定')
  await expect(error).toBeFocused()
  await expect(error).toBeInViewport()
  await expect(password).not.toHaveAttribute('aria-invalid', 'true')
  await expect(recovery.getByRole('button', { name: '生成新的恢复码', exact: true })).toBeEnabled()
  expect(requests).toBe(1)
  await confirmGeneration(page)
  const codes = page.getByRole('dialog', { name: '这组恢复码，只展示这一次', exact: true })
  await expect(codes).toBeVisible()
  await expect(codes.locator('li')).toHaveCount(8)
  await expect(recovery.locator('form').getByRole('alert')).toHaveCount(0)
  expect(requests).toBe(2)
})
