import type { Page } from '@playwright/test'

/** 按当前圈子页面的折叠菜单操作，避免依赖已移除的旧入口。 */
async function expand(page: Page, selector: string) {
  const menu = page.locator(selector)
  await menu.waitFor({ state: 'visible' })
  if ((await menu.getAttribute('open')) === null) await menu.locator('summary').click()
}

export async function clickCircleManagement(page: Page, name: string) {
  await expand(page, 'details.circle-manager-menu')
  await page.getByRole('button', { name, exact: true }).click()
}

export async function clickCircleTool(page: Page, name: string) {
  await expand(page, 'details.circle-tools-menu')
  await page.getByRole('button', { name, exact: true }).click()
}
