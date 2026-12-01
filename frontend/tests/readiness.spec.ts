import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('未登录可阅读隐私与使用说明，手机无横向溢出', async ({ page }) => {
  await page.goto('/login')
  await page
    .getByRole('navigation', { name: '使用与隐私' })
    .getByRole('link', { name: '隐私说明' })
    .click()
  await expect(page.getByRole('heading', { name: '隐私说明', exact: true })).toBeVisible()
  await expect(page.getByText('已经被别人保存的副本', { exact: false })).toBeVisible()
  await page.getByRole('link', { name: '阅读使用约定' }).click()
  await expect(page.getByRole('heading', { name: '使用约定', exact: true })).toBeVisible()
  await expect(page.getByText('邮件服务启用后绑定并验证邮箱', { exact: false })).toBeVisible()
  await expect(page.getByText('当前没有短信找回', { exact: false })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(audit.violations).toEqual([])
})

test('故障提示附带服务端请求编号，便于反馈排查', async ({ page }) => {
  const requestId = 'e271cb7e-463f-414f-a8e3-576af42858d9'
  await page.goto('/login')
  await page.route('**/api/auth/login', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'INTERNAL_ERROR', message: '服务暂时出了点问题', requestId }),
    }),
  )
  await page.getByLabel('账号', { exact: true }).fill('someone')
  await page.getByLabel('密码', { exact: true }).fill('Testing2026!')
  await page.getByRole('button', { name: '走进我们的空间' }).click()
  await expect(page.getByRole('alert')).toContainText(requestId)
})
