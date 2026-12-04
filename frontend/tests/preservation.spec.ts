import { selectOption } from './helpers/select-option'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { unzipSync, strFromU8 } from 'fflate'
import AxeBuilder from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'

const password = 'Preserve2026!'
async function write(request: APIRequestContext, path: string, data: unknown, method = 'POST') {
  const csrf = await (await request.get('/api/auth/csrf')).json() as { token: string; headerName: string }
  return request.fetch(path, { method, headers: { [csrf.headerName]: csrf.token }, data })
}
async function register(request: APIRequestContext) {
  const username = 'pres_' + Date.now() + Math.floor(Math.random() * 1000)
  const response = await write(request, '/api/auth/register', { username, password, confirmPassword: password, displayName: '长期保存验收', invitation: null })
  expect(response).toBeOK()
  return username
}

test('保护标记、设置、归档、完整 ZIP、停用恢复与删除取消闭环', async ({ page }, info) => {
  const username = await register(page.request)
  const posted = await write(page.request, '/api/posts', { kind: 'NOTE', visibility: 'SELF', circleId: null, title: '我的保存记录', body: '只有自己能读到的导出原文', occurredOn: null, timeLabel: '', location: '', linkUrl: '', mediaIds: [], requestKey: crypto.randomUUID() })
  expect(posted).toBeOK()
  const ownPost = await posted.json() as { id: number }
  const created = await write(page.request, '/api/circles', { name: '保存模式验收圈子', description: '', coverKey: 'forest' })
  expect(created).toBeOK()
  const circle = await created.json() as { id: number }
  const problems: string[] = []
  const lockedRequests: string[] = []
  page.on('pageerror', e => problems.push(e.message))
  page.on('response', response => { if (response.status() === 423) lockedRequests.push(response.url()) })
  await page.goto('/preservation')
  await expect(page.getByRole('heading', { name: '长期保存模式', exact: true })).toBeVisible()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const smallButtons = await page.locator('main button').evaluateAll(nodes => nodes.filter(node => {
      const r = node.getBoundingClientRect(); return r.width > 0 && r.height < 43
    }).map(node => node.textContent))
    expect(smallButtons).toEqual([])
  }
  await page.screenshot({ path: info.outputPath('preservation-desktop.png'), fullPage: true })
  const row = page.locator('.preservation-record').filter({ hasText: '我的保存记录' })
  await row.getByRole('button', { name: '标记长期保存', exact: true }).click()
  await expect(row.getByRole('button', { name: '取消保护标记' })).toHaveAttribute('aria-pressed', 'true')
  const saved = await (await page.request.get('/api/preservation/records?filter=saved')).json() as { items: { id: number }[] }
  expect(saved.items.map(item => item.id)).toContain(ownPost.id)
  await selectOption(page.getByLabel('本人记录自动移入回收站'), '365')
  await page.getByRole('button', { name: '保存设置', exact: true }).click()
  await expect(page.getByText('保存设置已更新。')).toBeVisible()
  const settings = await (await page.request.get('/api/preservation/settings')).json() as { retentionDays: number; retentionEnabledAt: string }
  expect(settings.retentionDays).toBe(365)
  expect(Date.parse(settings.retentionEnabledAt)).toBeGreaterThan(Date.now() + 29 * 86400000)
  const archives = page.getByRole('region', { name: '圈子只读档案' })
  await archives.getByRole('button', { name: '设为只读档案', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '设为只读档案', exact: true }).click()
  await expect(archives.getByRole('button', { name: '恢复圈子' })).toBeVisible()
  await archives.getByRole('button', { name: '恢复圈子' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '恢复圈子', exact: true }).click()
  await expect(archives.getByRole('button', { name: '设为只读档案', exact: true })).toBeVisible()
  expect((await (await page.request.get('/api/circles/' + circle.id)).json()).status).toBe('ACTIVE')
  const exporting = page.getByRole('region', { name: '完整账号导出' })
  await exporting.getByLabel('当前密码', { exact: true }).fill(password)
  const downloadPromise = page.waitForEvent('download')
  await exporting.getByRole('button', { name: '生成并下载完整 ZIP' }).click()
  const download = await downloadPromise
  const zip = unzipSync(await readFile((await download.path())!))
  const manifest = strFromU8(zip['account.json']!)
  expect(manifest).toContain('只有自己能读到的导出原文')
  expect(manifest).not.toContain('password_hash')
  await page.getByLabel('输入当前密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '暂时停用', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确认继续' }).click()
  await expect(page).toHaveURL(new RegExp('/login$'))
  expect(await page.evaluate(() => document.body.textContent)).not.toContain('我的保存记录')
  await page.getByLabel('账号', { exact: true }).fill(username)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '走进我们的空间', exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/preservation$'))
  await expect(page.getByRole('button', { name: '恢复账号正常使用' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '可信联系人' })).toHaveCount(0)
  await page.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')) })
  expect((await page.request.get('/api/preservation/records')).status()).toBe(423)
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.getByRole('region', { name: '账号生命周期' }).getByLabel('当前密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '恢复账号正常使用' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确认继续' }).click()
  await expect(page.getByRole('link', { name: '我的空间', exact: true })).toBeVisible()
  await exporting.getByLabel('当前密码', { exact: true }).fill(password)
  const again = page.waitForEvent('download')
  await exporting.getByRole('button', { name: '生成并下载完整 ZIP' }).click()
  await again
  await page.getByLabel('我确认已保存刚才下载的完整 ZIP').check()
  await page.getByLabel('再次输入账号').fill(username)
  await page.getByLabel('输入当前密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '申请永久删除并开始 30 天等待期' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '申请永久删除', exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/login$'))
  await page.getByLabel('账号', { exact: true }).fill(username)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '走进我们的空间', exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/preservation$'))
  await expect(page.getByRole('button', { name: '取消删除申请', exact: true })).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  expect((await page.request.get('/api/circles')).status()).toBe(423)
  await page.getByRole('region', { name: '账号生命周期' }).getByLabel('当前密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '取消删除申请', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确认继续' }).click()
  await expect(page.getByRole('link', { name: '我的空间', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 900 })
  expect((await new AxeBuilder({ page }).include('main.preservation-page').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([])
  await page.screenshot({ path: info.outputPath('preservation-mobile.png'), fullPage: true })
  expect(problems).toEqual([])
  expect(lockedRequests).toEqual([])
})
