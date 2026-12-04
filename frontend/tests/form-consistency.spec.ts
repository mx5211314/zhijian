import { test, expect } from '@playwright/test'
import { readdir, readFile } from 'node:fs/promises'
import { selectOption } from './helpers/select-option'
import AxeBuilder from '@axe-core/playwright'

async function login(page: import('@playwright/test').Page) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  await expect(await page.request.post('/api/auth/login', { data: { username: 'demo', password: 'Between2026!' }, headers: { [csrf.headerName]: csrf.token } })).toBeOK()
}

test('Vue 页面没有遗漏的原生下拉入口', async () => {
  const root = new URL('../src/', import.meta.url)
  const files = (await readdir(root, { recursive: true })).filter(file => file.endsWith('.vue') && !file.endsWith('AppSelect.vue'))
  const remaining = []
  for (const file of files) if ((await readFile(new URL(file.replaceAll(String.fromCharCode(92), '/'), root), 'utf8')).includes('<select')) remaining.push(file)
  expect(remaining).toEqual([])
})

test('实际登录与路由切换不画主内容大框，搜索只保留一层圆角焦点', async ({ page }, info) => {
  await page.goto('/login')
  await page.getByLabel('账号', { exact: true }).fill('demo')
  await page.getByLabel('密码', { exact: true }).fill('Between2026!')
  await page.getByRole('button', { name: '走进我们的空间', exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/$'))
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const main = page.locator('#main-content')
    expect(await main.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('none')
    const search = page.locator('.content-search-input input')
    await search.click()
    const styles = await search.evaluate(element => ({
      input: getComputedStyle(element).outlineStyle,
      label: getComputedStyle(element.closest('label')!).outlineStyle,
      row: getComputedStyle(element.closest('form')!).outlineStyle,
      shadow: getComputedStyle(element.closest('form')!).boxShadow,
    }))
    expect(styles.input).toBe('none'); expect(styles.label).toBe('none'); expect(styles.row).toBe('none'); expect(styles.shadow).not.toBe('none')
    await page.keyboard.press('Tab')
    const submit = page.getByRole('button', { name: '搜索', exact: true })
    await expect(submit).toBeFocused()
    expect(await submit.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('solid')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await page.screenshot({ path: info.outputPath('search-' + width + '.png'), fullPage: true })
  }
  await page.goto('/circle-todos')
  expect(await page.locator('#main-content').evaluate(element => getComputedStyle(element).outlineStyle)).toBe('none')
  await page.emulateMedia({ forcedColors: 'active' })
  const select = page.getByRole('combobox', { name: '查看范围', exact: true })
  await select.focus()
  expect(await select.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('solid')
})

for (const touch of [false, true]) test.describe(touch ? '触摸浏览器' : '电脑浏览器', () => {
  test.use({ hasTouch: touch, isMobile: touch })
  test('待办选择菜单四种宽度可选可关、无溢出，键盘与动态选项有效', async ({ page }, info) => {
    await login(page)
    await page.goto('/circle-todos')
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
    const trigger = page.getByRole('combobox', { name: '查看范围', exact: true })
    await expect(trigger).toContainText('所有圈子')
    for (const large of [false, true]) {
      await page.evaluate(value => document.documentElement.toggleAttribute('data-accessibility-large-text', value), large)
      for (const width of [320, 390, 430, 1440]) {
        await page.setViewportSize({ width, height: width < 500 ? 844 : 900 })
        if (touch) await trigger.tap(); else await trigger.click()
        const menu = page.getByRole('listbox', { name: '查看范围', exact: true })
        await expect(menu).toBeVisible()
        const bounds = (await menu.boundingBox())!
        expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1)
        expect(bounds.y).toBeGreaterThanOrEqual(0); expect(bounds.y + bounds.height).toBeLessThanOrEqual(width < 500 ? 844 : 900)
        const options = menu.getByRole('option')
        expect(await options.count()).toBeGreaterThan(1)
        for (const option of await options.all()) {
          expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44)
          expect(await option.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
        }
        await page.screenshot({ path: info.outputPath('todos-' + width + (large ? '-large' : '') + '.png'), fullPage: true })
        const option = options.nth(1), name = (await option.innerText()).trim()
        if (touch) await option.tap(); else await option.click()
        await expect(trigger).toHaveText(name)
        await expect(menu).toBeHidden()
        await expect(trigger).toBeFocused()
        await trigger.press('Home'); await trigger.press('Enter')
        await expect(trigger).toContainText('所有圈子')
        await trigger.press('ArrowDown'); await trigger.press('Escape')
        await expect(menu).toBeHidden()
        const layout = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, offenders: [...document.querySelectorAll('main *')].filter(element => element.getBoundingClientRect().right > innerWidth + 1).slice(0, 6).map(element => ({ tag: element.tagName, cls: element.className, width: element.getBoundingClientRect().width })) }))
        expect(layout.scroll, JSON.stringify({ large, ...layout })).toBeLessThanOrEqual(width + 1)
      }
    }
    expect((await new AxeBuilder({ page }).include('.circle-todos').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([])
    expect(errors).toEqual([])
  })
})

test('数值选项保存为数字，重新载入保留选中值', async ({ page }) => {
  await login(page)
  await page.goto('/preservation')
  const control = page.getByRole('combobox', { name: '本人记录自动移入回收站', exact: true })
  await selectOption(control, '365')
  await expect(control).toContainText('满 1 年')
  const response = page.waitForResponse(value => value.url().includes('/api/preservation/settings') && value.request().method() !== 'GET')
  await page.getByRole('button', { name: '保存设置', exact: true }).click()
  expect((await response).request().postDataJSON().retentionDays).toBe(365)
  await page.reload()
  await expect(control).toContainText('满 1 年')
})
