import { expect, type Page } from '@playwright/test'

/** 手机易用设置从具名菜单进入，桌面与认证页保持直达。 */
export async function openAccessibility(page: Page) {
  const trigger = page.getByLabel('打开易用设置', { exact: true })
  if (!(await trigger.isVisible())) await page.getByLabel('更多功能', { exact: true }).click()
  await expect(trigger).toBeVisible()
  await trigger.click()
}
