import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import type { LedgerDetail } from '../src/lib/ledger'

async function write(request: APIRequestContext, method: 'post' | 'put' | 'patch' | 'delete', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const result = await request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(result).toBeOK()
  const body = await result.text()
  return body ? JSON.parse(body) : undefined
}
async function setup(page: Page, peer: APIRequestContext) {
  const group = await write(page.request, 'post', '/api/circles', { name: '旅行账本' + randomUUID().slice(0, 6), description: '', coverKey: 'forest' })
  const invite = await write(page.request, 'post', '/api/circles/' + group.id + '/invites')
  await write(peer, 'post', '/api/auth/register', { username: 'ledger_' + randomUUID().slice(0, 8), displayName: '同行朋友', password: 'Ledger2026!safe', confirmPassword: 'Ledger2026!safe', invitation: invite.token })
  const requests = await (await page.request.get('/api/circles/' + group.id + '/join-requests?status=PENDING')).json()
  await write(page.request, 'post', '/api/circles/' + group.id + '/join-requests/' + requests.items[0].id + '/decision', { decision: 'APPROVE', note: '' })
  const owner = await (await page.request.get('/api/auth/me')).json(), friend = await (await peer.get('/api/auth/me')).json()
  return { group, owner, friend }
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, 'post', '/api/auth/login', { username: 'demo', password: 'Between2026!' })
})

test('新建账本、平均分、修改、自定义部分分摊、部分结清、撤销和作废', async ({ page, playwright, baseURL }, testInfo) => {
  const peer = await playwright.request.newContext({ baseURL })
  try {
    const { group, owner, friend } = await setup(page, peer)
    await page.goto('/circles/' + group.id + '?tab=ledgers')
    await expect(page.getByRole('heading', { name: '聚会与旅行账本', exact: true })).toBeVisible()
    await page.getByRole('button', { name: '新建账本', exact: true }).click()
    const create = page.getByRole('dialog', { name: '新建聚会与旅行账本', exact: true })
    await create.getByLabel('账本名称', { exact: true }).fill('海边两日游')
    await create.getByLabel('同行朋友', { exact: true }).check()
    await create.getByRole('button', { name: '创建账本', exact: true }).click()
    await expect(page.getByRole('heading', { name: '海边两日游', exact: true })).toBeVisible()
    await page.getByRole('button', { name: '记一笔', exact: true }).click()
    const editor = page.getByRole('dialog', { name: '记一笔开销', exact: true })
    await editor.getByLabel('用途', { exact: true }).fill('海边晚饭')
    await editor.getByLabel('金额（元）', { exact: true }).fill('100.01')
    await editor.getByLabel('发生日期', { exact: true }).fill('2026-11-26')
    await editor.getByRole('button', { name: '保存开销', exact: true }).click()
    const expense = page.getByRole('article', { name: '海边晚饭的开销明细', exact: true })
    await expect(expense).toContainText('¥100.01')
    await expense.locator('summary').click()
    await expect(expense).toContainText('¥50.01'); await expect(expense).toContainText('¥50.00')
    await expense.getByRole('button', { name: '修改', exact: true }).click()
    const edit = page.getByRole('dialog', { name: '修改这笔开销', exact: true })
    await edit.getByLabel('金额（元）', { exact: true }).fill('100.00')
    await edit.getByRole('button', { name: '保存开销', exact: true }).click()
    await page.getByRole('button', { name: '记一笔', exact: true }).click()
    await editor.getByLabel('用途', { exact: true }).fill('只替朋友买门票')
    await editor.getByLabel('金额（元）', { exact: true }).fill('40.00')
    await editor.getByRole('radio', { name: '自定义金额', exact: true }).check()
    const shares = editor.getByRole('group', { name: /参与分摊/ })
    await shares.getByRole('checkbox').first().uncheck()
    await editor.getByLabel('同行朋友的分摊金额', { exact: true }).fill('39.99')
    await editor.getByRole('button', { name: '保存开销', exact: true }).click()
    await expect(editor.getByRole('alert')).toContainText('合计')
    await editor.getByLabel('同行朋友的分摊金额', { exact: true }).fill('40.00')
    await editor.getByRole('button', { name: '保存开销', exact: true }).click()
    const summary = page.getByRole('region', { name: '结算汇总', exact: true })
    await expect(summary.getByRole('article', { name: '同行朋友的结算汇总', exact: true })).toContainText('待付 ¥90.00')
    await page.getByRole('button', { name: '确认线下结清', exact: true }).click()
    const confirm = page.getByRole('dialog', { name: '确认线下结清', exact: true })
    await confirm.getByLabel('本次结算金额（元）', { exact: true }).fill('30.00')
    await confirm.getByRole('checkbox').check()
    await confirm.getByRole('button', { name: '确认并保留记录', exact: true }).click()
    await expect(summary).toContainText('待付 ¥60.00')
    await expect(page.getByRole('button', { name: '记一笔', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: '撤销这条结算', exact: true }).click()
    const reverse = page.getByRole('dialog', { name: '撤销这条结算', exact: true })
    await reverse.getByLabel('撤销原因', { exact: true }).fill('先补齐最后一笔，再核对')
    await reverse.getByRole('button', { name: '确认撤销', exact: true }).click()
    await expect(summary).toContainText('待付 ¥90.00')
    await expect(page.getByRole('region', { name: '结算记录', exact: true })).toContainText('先补齐最后一笔，再核对')
    const ticket = page.getByRole('article', { name: '只替朋友买门票的开销明细', exact: true })
    await ticket.getByRole('button', { name: '作废', exact: true }).click()
    const voidDialog = page.getByRole('dialog', { name: '作废这笔开销', exact: true })
    await voidDialog.getByLabel('作废原因', { exact: true }).fill('门票已退款')
    await voidDialog.getByRole('button', { name: '确认作废', exact: true }).click()
    await expect(summary).toContainText('待付 ¥50.00')
    await page.getByRole('button', { name: '确认线下结清', exact: true }).click()
    await confirm.getByRole('checkbox').check()
    await confirm.getByRole('button', { name: '确认并保留记录', exact: true }).click()
    await expect(page.getByRole('heading', { name: '大家的账已平', exact: true })).toBeVisible()
    await expect(summary.getByRole('article')).toHaveCount(2)
    await expect(await peer.get('/api/circles/' + group.id + '/ledgers')).toBeOK()
    const list = await (await peer.get('/api/circles/' + group.id + '/ledgers')).json()
    const result: LedgerDetail = await (await peer.get('/api/circles/' + group.id + '/ledgers/' + list.items[0].id)).json()
    expect(result.total).toBe('100.00'); expect(result.settlements).toHaveLength(2)
    expect(result.settlements.filter(s => s.reversedAt)).toHaveLength(1)
    expect(result.participants.map(p => p.userId)).toEqual([owner.id, friend.id].sort((a: number, b: number) => a - b))
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '页面在 ' + width + 'px 宽度下不横向溢出').toBe(true)
      expect(await page.locator('.circle-ledgers').evaluate(el => el.scrollWidth <= el.clientWidth), '账本在 ' + width + 'px 宽度下不横向溢出').toBe(true)
    }
    expect((await new AxeBuilder({ page }).include('.circle-ledgers').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([])
    await page.locator('.ledger-detail').screenshot({ path: testInfo.outputPath('ledger-mobile.png') })
  } finally { await peer.dispose() }
})

test('多人记账的版本冲突保留草稿，创建与记账响应丢失重试不重复', async ({ page, playwright, baseURL }) => {
  const peer = await playwright.request.newContext({ baseURL })
  try {
    const { group, owner, friend } = await setup(page, peer)
    const base = '/api/circles/' + group.id + '/ledgers'
    await page.goto('/circles/' + group.id + '?tab=ledgers')
    let droppedCreate = false
    await page.route('**/api/circles/' + group.id + '/ledgers', async route => {
      if (route.request().method() !== 'POST' || droppedCreate) { await route.continue(); return }
      droppedCreate = true; await route.fetch(); await route.abort('failed')
    })
    await page.getByRole('button', { name: '新建账本', exact: true }).click()
    const create = page.getByRole('dialog', { name: '新建聚会与旅行账本', exact: true })
    await create.getByLabel('账本名称', { exact: true }).fill('重试验收账本')
    await create.getByLabel('同行朋友', { exact: true }).check()
    await create.getByRole('button', { name: '创建账本', exact: true }).click()
    await create.getByRole('button', { name: '重试并核对创建结果', exact: true }).click()
    const list = await (await page.request.get(base)).json(); expect(list.items).toHaveLength(1)
    const id = list.items[0].id
    await page.getByRole('button', { name: '记一笔', exact: true }).click()
    const editor = page.getByRole('dialog', { name: '记一笔开销', exact: true })
    await editor.getByLabel('用途', { exact: true }).fill('我的草稿车费')
    await editor.getByLabel('金额（元）', { exact: true }).fill('20.00')
    await write(peer, 'post', base + '/' + id + '/expenses', { purpose: '朋友先记的晚饭', amount: '10.00', payerId: friend.id, occurredOn: '2026-11-26', splitMode: 'EQUAL', shares: [{ userId: owner.id }, { userId: friend.id }], revision: 0, requestKey: randomUUID() })
    await editor.getByRole('button', { name: '保存开销', exact: true }).click()
    await expect(editor.getByRole('alert')).toContainText('账本已更新')
    await editor.getByRole('button', { name: '刷新账本并保留填写内容', exact: true }).click()
    await expect(editor.getByLabel('用途', { exact: true })).toHaveValue('我的草稿车费')
    let droppedExpense = false
    await page.route('**/api/circles/' + group.id + '/ledgers/' + id + '/expenses', async route => {
      if (route.request().method() !== 'POST' || droppedExpense) { await route.continue(); return }
      droppedExpense = true; await route.fetch(); await route.abort('failed')
    })
    await editor.getByRole('button', { name: '保存开销', exact: true }).click()
    await editor.getByRole('button', { name: '重试并核对保存结果', exact: true }).click()
    const result: LedgerDetail = await (await page.request.get(base + '/' + id)).json()
    expect(result.expenses).toHaveLength(2); expect(result.total).toBe('30.00')
  } finally { await peer.dispose() }
})

test('非参与成员不可见，归档后只读，移动端表单和键盘可操作', async ({ page, playwright, baseURL }) => {
  const peer = await playwright.request.newContext({ baseURL })
  try {
    const { group, owner } = await setup(page, peer)
    const base = '/api/circles/' + group.id + '/ledgers'
    const d = await write(page.request, 'post', base, { title: '仅本人参与的账本', description: '长说明'.repeat(30), participantIds: [owner.id], requestKey: randomUUID() })
    expect((await peer.get(base + '/' + d.id)).status()).toBe(404)
    expect((await (await peer.get(base)).json()).items).toHaveLength(0)
    await page.goto('/circles/' + group.id + '?tab=ledgers')
    await page.getByRole('button', { name: /仅本人参与的账本/ }).click()
    await page.getByRole('button', { name: '记一笔', exact: true }).click()
    const editor = page.getByRole('dialog', { name: '记一笔开销', exact: true })
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      expect(await editor.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }
    await editor.getByLabel('用途', { exact: true }).fill('自己的咖啡')
    await editor.getByLabel('金额（元）', { exact: true }).fill('18.00')
    await editor.getByRole('button', { name: '保存开销', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(editor).not.toBeVisible()
    await write(page.request, 'post', '/api/circles/' + group.id + '/archive')
    await page.reload()
    await page.getByRole('button', { name: /仅本人参与的账本/ }).click()
    await expect(page.locator('.circle-ledgers')).toContainText('圈子已归档，账本和结算记录可继续查看。')
    await expect(page.getByRole('button', { name: '记一笔', exact: true })).toHaveCount(0)
    const result: LedgerDetail = await (await page.request.get(base + '/' + d.id)).json()
    expect(result.canWrite).toBe(false)
  } finally { await peer.dispose() }
})
