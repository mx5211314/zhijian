import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'

async function write(request: APIRequestContext, method: 'post' | 'put', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
}
async function create(request: APIRequestContext, path: string, data: unknown) {
  const result = await write(request, 'post', path, data); await expect(result).toBeOK(); return result.json()
}
async function account(request: APIRequestContext) {
  const username = 'org_' + randomUUID().slice(0, 8), password = 'Organization2026!'
  await create(request, '/api/auth/register', { username, password, confirmPassword: password, displayName: '圈子整理测试' })
  return { username, password }
}
async function circle(request: APIRequestContext, name: string) {
  return create(request, '/api/circles', { name, description: '留着慢慢回看的小空间。', coverKey: 'forest' })
}
async function openOrganizer(page: Page) {
  await page.getByRole('button', { name: '整理圈子', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '整理我的圈子', exact: true })
  await expect(dialog.getByRole('button', { name: '保存整理', exact: true })).toBeEnabled(); return dialog
}
async function save(page: Page) {
  const response = page.waitForResponse(r => r.url().endsWith('/api/circles/organization') && r.request().method() === 'PUT' && r.ok())
  await page.getByRole('button', { name: '保存整理', exact: true }).click(); await response
  await expect(page.getByRole('dialog', { name: '整理我的圈子', exact: true })).not.toBeVisible()
}
async function noOverflow(page: Page) { expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true) }

test('个人排序和置顶保存后刷新恢复，侧栏同步，窄屏可操作', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await account(page.request)
  const first = await circle(page.request, '一起散步'), second = await circle(page.request, '周末做饭'), third = await circle(page.request, '随手拍照')
  await page.goto('/circles'); let dialog = await openOrganizer(page)
  await dialog.getByRole('button', { name: '置顶' + third.name, exact: true }).click()
  await dialog.getByRole('combobox', { name: second.name + '在其他圈子中的位置', exact: true }).click()
  await dialog.getByRole('option', { name: '第 1 位', exact: true }).click()
  await expect(dialog.locator('[data-organization-circle]').first()).toContainText(third.name)
  const violations = (await new AxeBuilder({ page }).include('dialog[open]').analyze()).violations.filter(v => ['serious', 'critical'].includes(v.impact ?? ''))
  expect(violations).toEqual([])
  await save(page)
  await expect(page.locator('[data-circle-card]').first()).toContainText(third.name)
  await expect(page.locator('.sidebar-circle').first()).toContainText(third.name)
  await page.reload()
  await expect(page.locator('[data-circle-card]').first()).toHaveAttribute('data-circle-card', String(third.id))
  expect((await (await page.request.get('/api/circles')).json()).map((c: { id: number }) => c.id)).toEqual([third.id, second.id, first.id])
  await page.setViewportSize({ width: 390, height: 844 }); dialog = await openOrganizer(page)
  await noOverflow(page); await dialog.screenshot({ path: '../runtime/circle-organization-20261127/organizer-mobile.png' })
  await dialog.getByRole('button', { name: '已置顶，取消置顶' + third.name, exact: true }).click(); await save(page)
  await noOverflow(page); expect(errors).toEqual([])
})

test('归档前查看影响并可取消，确认后原成员可只读进入和圈主恢复', async ({ page, browser, baseURL }) => {
  await account(page.request)
  const group = await circle(page.request, '还会再相聚')
  const post = await create(page.request, '/api/posts', { kind: 'NOTE', visibility: 'CIRCLE', circleId: group.id, title: '那天下午', body: '我们一起走了很远。', timeLabel: '', location: '', linkUrl: '', mediaIds: [] })
  const memberContext = await browser.newContext({ baseURL })
  try {
    await account(memberContext.request)
    const invite = await create(page.request, '/api/circles/' + group.id + '/invites', {})
    const application = await create(memberContext.request, '/api/invitations/' + invite.token + '/accept', {})
    await create(page.request, '/api/circles/' + group.id + '/join-requests/' + application.id + '/decision', { decision: 'APPROVE', note: '' })
    await page.goto('/circles/' + group.id)
    if (await page.locator('.circle-manager-menu').getAttribute('open') === null) await page.locator('.circle-manager-menu summary').click()
    await page.getByRole('button', { name: '归档', exact: true }).click()
    let impact = page.getByRole('alertdialog', { name: '归档影响范围', exact: true })
    await expect(impact).toContainText('2 位成员'); await expect(impact).toContainText('1 件记录'); await expect(impact).toContainText('只读')
    await impact.getByRole('button', { name: '取消', exact: true }).click()
    expect((await (await page.request.get('/api/circles/' + group.id)).json()).status).toBe('ACTIVE')
    await page.locator('.circle-manager-menu summary').click()
    await page.getByRole('button', { name: '归档', exact: true }).click()
    impact = page.getByRole('alertdialog', { name: '归档影响范围', exact: true }); await impact.getByRole('button', { name: '确认归档', exact: true }).click()
    await expect(page.getByText('这个圈子已归档，内容仍可查看，发布和邀请暂时关闭。', { exact: true })).toBeVisible()
    await expect(page.locator('.circle-home-heading').getByRole('button', { name: '记一件小事', exact: true }).first()).toBeDisabled()
    if (await page.locator('.circle-manager-menu').getAttribute('open') === null) await page.locator('.circle-manager-menu summary').click()
    await expect(page.getByRole('button', { name: '编辑圈子', exact: true })).toHaveCount(0)
    const memberPage = await memberContext.newPage(); await memberPage.goto('/circles')
    await memberPage.getByRole('button', { name: /查看已归档的圈子/ }).click()
    await memberPage.locator('.circle-grid a').filter({ hasText: group.name }).click()
    await expect(memberPage.getByRole('heading', { name: group.name, exact: true })).toBeVisible()
    expect((await (await memberContext.request.get('/api/posts/' + post.id)).json()).post.body).toContain('我们一起走了很远')
    await expect(memberPage.locator('.circle-home-heading').getByRole('button', { name: '记一件小事', exact: true }).first()).toBeDisabled()
    expect((await memberContext.request.get('/api/circles/' + group.id + '/archive-impact')).status()).toBe(403)
    await page.getByRole('button', { name: '恢复', exact: true }).click()
    await expect.poll(async () => (await (await page.request.get('/api/circles/' + group.id)).json()).status).toBe('ACTIVE')
  } finally { await memberContext.close() }
})

test('影响预览失败时不归档，重试会重新获取预览', async ({ page }) => {
  await account(page.request); const group = await circle(page.request, '不要误归档')
  let archives = 0; page.on('request', r => { if (r.url().endsWith('/archive') && r.method() === 'POST') archives++ })
  await page.route('**/api/circles/' + group.id + '/archive-impact', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"预览暂时不可用"}' }))
  await page.goto('/circles/' + group.id); await page.locator('.circle-manager-menu summary').click()
  await page.getByRole('button', { name: '归档', exact: true }).click()
  await expect(page.getByText('预览暂时不可用', { exact: false }).first()).toBeVisible()
  expect(archives).toBe(0); await expect(page.getByRole('alertdialog', { name: '归档影响范围', exact: true })).toHaveCount(0)
  await page.unroute('**/api/circles/' + group.id + '/archive-impact')
  await page.locator('.circle-manager-menu summary').click()
  await page.getByRole('button', { name: '归档', exact: true }).click()
  await expect(page.getByRole('alertdialog', { name: '归档影响范围', exact: true })).toBeVisible()
  expect(archives).toBe(0)
})

test('长期未更新提示可以暂缓，保存失败不伪装成功', async ({ page }) => {
  await account(page.request); const group = await circle(page.request, '慢慢写就好')
  let snoozed = false
  await page.route('**/api/circles/page*', async route => {
    const response = await route.fetch(); const body = await response.json()
    body.items = body.items.map((c: { id: number }) => ({ ...c, inactivityHint: c.id === group.id && !snoozed }))
    await route.fulfill({ response, json: body })
  })
  await page.route('**/api/circles/' + group.id + '/organization/snooze', async route => {
    const response = await route.fetch(); snoozed = true; await route.fulfill({ response })
  })
  await page.goto('/circles'); const hint = page.getByRole('complementary', { name: '圈子温和提示' })
  await expect(hint).toContainText('故事会一直保留'); await hint.getByRole('button', { name: '30 天后再提醒', exact: true }).click()
  await expect(hint).toHaveCount(0)
  expect((await (await page.request.get('/api/circles/' + group.id)).json()).status).toBe('ACTIVE')
  const dialog = await openOrganizer(page)
  await page.route('**/api/circles/organization', route => route.fulfill({ status: 409, contentType: 'application/json', body: '{"message":"圈子列表已变化，请重新加载"}' }))
  await dialog.getByRole('button', { name: '保存整理', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('圈子列表已变化'); await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: '保存整理', exact: true })).toBeDisabled()
})
