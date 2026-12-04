import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { itemToday, type SharedItem } from '../src/lib/shared-items'

async function write(request: APIRequestContext, method: 'post' | 'put' | 'patch' | 'delete', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function register(request: APIRequestContext, displayName = '物品验收') {
  const result = await write(request, 'post', '/api/auth/register', { username: 'item_' + randomUUID().replaceAll('-', '').slice(0, 14), password: 'Between2026!', confirmPassword: 'Between2026!', displayName })
  await expect(result).toBeOK()
  return (await result.json()).user as { id: number; displayName: string }
}
async function circle(request: APIRequestContext) {
  const result = await write(request, 'post', '/api/circles', { name: '借还验收 ' + randomUUID().slice(0, 6), description: '', coverKey: 'forest' })
  await expect(result).toBeOK()
  return (await result.json()).id as number
}
const png = { name: '交接.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG4cAAAAASUVORK5CYII=', 'base64') }
async function multipart(request: APIRequestContext, url: string, data: object, withPhoto = false) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request.post(url, { headers: { [csrf.headerName]: csrf.token }, multipart: {
    data: { name: 'data.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) },
    ...(withPhoto ? { photos: png } : {}),
  } })
}
async function create(request: APIRequestContext, circleId: number, ownerId: number, name = '一起用的露营相机') {
  const result = await multipart(request, '/api/circles/' + circleId + '/shared-items', { name, description: '含镜头盖、充电线，交接时一起核对。', custodianId: ownerId, requestKey: randomUUID() })
  await expect(result).toBeOK()
  return await result.json() as SharedItem
}
async function join(owner: APIRequestContext, borrower: APIRequestContext, circleId: number) {
  const inviteResponse = await write(owner, 'post', '/api/circles/' + circleId + '/invites')
  await expect(inviteResponse).toBeOK()
  const invite = await inviteResponse.json()
  const requested = await write(borrower, 'post', '/api/invitations/' + invite.token + '/accept')
  await expect(requested).toBeOK()
  const response = await owner.get('/api/circles/' + circleId + '/join-requests?status=PENDING')
  await expect(response).toBeOK()
  const page = await response.json()
  const decision = await write(owner, 'post', '/api/circles/' + circleId + '/join-requests/' + page.items[0].id + '/decision', { decision: 'APPROVE', note: '' })
  await expect(decision).toBeOK()
}
async function open(page: Page, id: number) {
  await page.goto('/circles/' + id + '?tab=items')
  await expect(page.getByRole('heading', { name: '共享物品与借还' })).toBeVisible()
}
test('登记照片和保管人、编辑、筛选、刷新与移除', async ({ page }) => {
  const owner = await register(page.request), id = await circle(page.request)
  await page.goto('/circles/' + id)
  await page.locator('.circle-tools-menu > summary').click()
  await page.getByRole('button', { name: '共享物品', exact: true }).click()
  await expect(page).toHaveURL(url => url.searchParams.get('tab') === 'items')
  await page.getByRole('button', { name: '登记物品', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '登记共享物品' })
  await editor.getByLabel('物品名称', { exact: true }).fill('朋友间的相机')
  await editor.getByLabel('物品说明', { exact: true }).fill('含镜头盖、充电器，请轻拿轻放。')
  await selectOption(editor.getByLabel('保管人', { exact: false }), String(owner.id))
  await editor.getByLabel('物品照片（可选）', { exact: false }).setInputFiles(png)
  await editor.getByRole('button', { name: '保存物品', exact: true }).click()
  await expect(editor).not.toBeVisible()
  await expect(page.locator('.shared-detail h3')).toHaveText('朋友间的相机')
  await expect(page.locator('.shared-detail-cover img')).toBeVisible()
  await page.getByRole('button', { name: '编辑物品', exact: true }).click()
  const editing = page.getByRole('dialog', { name: '编辑物品', exact: true })
  await editing.getByLabel('物品名称', { exact: true }).fill('相机和镜头')
  await editing.getByRole('button', { name: '保存物品', exact: true }).click()
  await expect(page.locator('.shared-detail h3')).toHaveText('相机和镜头')
  await page.getByRole('button', { name: '返回物品架', exact: true }).click()
  await page.getByRole('button', { name: '我登记的', exact: true }).click()
  await expect(page.locator('.shared-card')).toHaveCount(1)
  await page.getByRole('searchbox', { name: '搜索物品' }).fill('不存在的物品')
  await expect(page.locator('.shared-card')).toHaveCount(0)
  await page.getByRole('searchbox', { name: '搜索物品' }).fill('相机')
  await expect(page.locator('.shared-card')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('.shared-card h3')).toHaveText('相机和镜头')
  await page.locator('.shared-card').click()
  await page.getByRole('button', { name: '移除物品', exact: true }).click()
  await page.getByRole('alertdialog', { name: '移除共享物品' }).getByRole('button', { name: '移除物品', exact: true }).click()
  await expect(page.locator('.shared-card')).toHaveCount(0)
})

test('两位圈友完成申请、批准、借出照片、延期和归还', async ({ page, browser }) => {
  const owner = await register(page.request), id = await circle(page.request), item = await create(page.request, id, owner.id)
  const friendContext = await browser.newContext({ baseURL: 'http://127.0.0.1:5225' })
  try {
    const friendPage = await friendContext.newPage()
    await register(friendContext.request, '借相机的朋友')
    await join(page.request, friendContext.request, id)
    await open(friendPage, id)
    await friendPage.locator('.shared-card').click()
    await friendPage.getByRole('button', { name: '申请借用', exact: true }).click()
    const application = friendPage.getByRole('dialog', { name: '申请借用', exact: true })
    await application.getByLabel('借用日期', { exact: true }).fill(itemToday())
    await application.getByLabel('预计归还日期', { exact: true }).fill(itemToday())
    await application.getByLabel('借用说明（可选）').fill('借去露营拍照，晚上归还。')
    await application.getByRole('button', { name: '提交借用申请' }).click()
    await expect(friendPage.locator('.shared-loan')).toContainText('等待物主确认')
    await open(page, id)
    await page.locator('.shared-card').click()
    await page.getByRole('button', { name: '同意借用', exact: true }).click()
    await expect(page.locator('.shared-detail')).toContainText('待借出交接')
    await page.getByRole('button', { name: '记录借出交接', exact: true }).click()
    const outbound = page.getByRole('dialog', { name: '记录借出交接', exact: true })
    await outbound.getByLabel('交接说明', { exact: true }).fill('镜头和配件齐全，当面确认外观无损。')
    await outbound.getByLabel('交接照片（可选）', { exact: false }).setInputFiles(png)
    await outbound.getByRole('button', { name: '确认借出', exact: true }).click()
    await expect(page.locator('.shared-history')).toContainText('镜头和配件齐全')
    await expect(page.locator('.shared-history img')).toBeVisible()
    await page.getByRole('button', { name: '延长归还时间', exact: true }).click()
    const extension = page.getByRole('dialog', { name: '延长归还时间', exact: true })
    const future = new Date(Date.now() + 3 * 86400000), futureDay = itemToday(future)
    await extension.getByLabel('新的归还日期', { exact: true }).fill(futureDay)
    await extension.getByLabel('延期说明', { exact: true }).fill('朋友多玩两天，已约好新日期。')
    await extension.getByRole('button', { name: '保存延期' }).click()
    await expect(page.locator('.shared-history')).toContainText('归还延期')
    await page.getByRole('button', { name: '确认归还交接', exact: true }).click()
    const returned = page.getByRole('dialog', { name: '记录归还交接', exact: true })
    await returned.getByLabel('交接说明', { exact: true }).fill('收到全部配件，设备正常。')
    await returned.getByRole('button', { name: '确认收到并归还' }).click()
    await expect(page.locator('.shared-detail')).toContainText('可借用')
    await expect(page.locator('.shared-loan')).toContainText('已归还')
    await friendPage.reload()
    await friendPage.locator('.shared-card').click()
    await expect(friendPage.locator('.shared-history')).toContainText('收到全部配件')
    await friendPage.goto('/notifications?tab=items')
    await expect(friendPage.getByRole('heading', { name: '借还提醒', exact: true })).toBeVisible()
    await expect(friendPage.locator('.shared-notice-list')).toContainText('已确认归还')
    expect((await friendContext.request.get('/api/circles/' + id + '/shared-items/' + item.id)).ok()).toBe(true)
  } finally { await friendContext.close() }
})

test('手机物品架和表单可操作，无横向溢出与严重无障碍问题', async ({ page }, info) => {
  const owner = await register(page.request), id = await circle(page.request)
  await create(page.request, id, owner.id, '双人帐篷'); await create(page.request, id, owner.id, '朋友间流转的一本书')
  await page.setViewportSize({ width: 390, height: 844 }); await open(page, id)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  await expect(page.locator('.shared-card')).toHaveCount(2)
  const accessibility = await new AxeBuilder({ page }).include('.shared-items').analyze()
  expect(accessibility.violations.filter(v => ['critical', 'serious'].includes(v.impact ?? ''))).toEqual([])
  await page.screenshot({ path: info.outputPath('shared-items-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: '登记物品', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '登记共享物品' })
  await expect(editor.getByRole('button', { name: '保存物品', exact: true })).toBeVisible()
  const dialogAccessibility = await new AxeBuilder({ page }).include('dialog[open]').analyze()
  expect(dialogAccessibility.violations.filter(v => ['critical', 'serious'].includes(v.impact ?? ''))).toEqual([])
  await editor.getByRole('button', { name: '取消', exact: true }).click()
})
