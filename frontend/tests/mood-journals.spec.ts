import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'

const output = resolve('..', 'runtime', 'mood-journals-20261126')
async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  const body = await response.text()
  return body ? JSON.parse(body) : undefined
}
async function signIn(request: APIRequestContext, username = 'demo') {
  expect((await (await request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' })
}
function today() {
  const now = new Date()
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
}

test('个人入口、默认私密、逐字段分享、圈内浏览与撤回', async ({ page, browser, baseURL }) => {
  await signIn(page.request)
  await page.goto('/profile')
  await page.locator('.profile-tools-compact > summary').click()
  await page.getByRole('link', { name: /心情与生活手记/ }).click()
  await expect(page.getByRole('heading', { name: '心情与生活手记', exact: true })).toBeVisible()
  const editor = page.locator('.mood-editor')
  const save = editor.getByRole('button', { name: '收好今天', exact: true })
  await expect(save).toBeEnabled()
  await editor.getByRole('button', { name: '开心', exact: false }).click()
  await editor.getByLabel('想记下的一点缘由', { exact: false }).fill('只愿意留给自己的缘由')
  await editor.getByLabel('今天做了什么', { exact: false }).fill('沿河散步')
  await editor.getByLabel('一首歌', { exact: false }).fill('晚风')
  await editor.getByLabel('一本书', { exact: false }).fill('小王子')
  await save.click()
  await expect(editor.getByRole('button', { name: '保存修改', exact: true })).toBeEnabled()
  const entryDate = today()
  const own = await (
    await page.request.get('/api/mood-journals?month=' + entryDate.slice(0, 7))
  ).json()
  const journal = own.find((item: { entryDate: string }) => item.entryDate === entryDate)
  expect(journal.shares).toEqual([])
  const circles = await (await page.request.get('/api/circles')).json()
  const circle = circles.find((item: { name: string }) => item.name === '周末出逃计划')
  const friendContext = await browser.newContext({ baseURL })
  try {
    await signIn(friendContext.request, 'xiaolin')
    const sharedPath = '/api/circles/' + circle.id + '/mood-journals?month=' + entryDate.slice(0, 7)
    expect(await (await friendContext.request.get(sharedPath)).json()).toEqual([])
    const row = editor
      .locator('.mood-share-row')
      .filter({ has: page.getByText(circle.name, { exact: true }) })
    await row.getByRole('button', { name: '分享心情', exact: true }).click()
    const revoke = row.getByRole('button', { name: '已分享 · 收回', exact: true })
    await expect(revoke).toBeEnabled()
    const projection = await (await friendContext.request.get(sharedPath)).json()
    expect(projection).toHaveLength(1)
    expect(projection[0]).toMatchObject({
      mood: 'HAPPY',
      reason: '',
      activity: '',
      song: '',
      book: '',
    })
    expect(projection[0]).not.toHaveProperty('id')
    await row.getByText('分享内容设置', { exact: true }).click()
    await row.getByRole('checkbox', { name: '分享活动', exact: true }).check()
    await expect(revoke).toBeEnabled()
    expect((await (await friendContext.request.get(sharedPath)).json())[0]).toMatchObject({
      activity: '沿河散步',
      reason: '',
      song: '',
      book: '',
    })
    const friend = await friendContext.newPage()
    await friend.goto('/circles/' + circle.id + '?tab=mood-journals')
    await expect(friend.getByRole('heading', { name: '圈友分享的心情', exact: true })).toBeVisible()
    await expect(friend.locator('.mood-shared-entry')).toContainText('沿河散步')
    await expect(friend.locator('.mood-shared-entry')).not.toContainText('只愿意留给自己的缘由')
    await mkdir(output, { recursive: true })
    await page.screenshot({ path: resolve(output, 'desktop.png'), fullPage: true })
    const audit = await new AxeBuilder({ page })
      .include('.mood-page')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    await writeFile(resolve(output, 'desktop-accessibility.json'), JSON.stringify(audit, null, 2))
    expect(
      audit.violations.map((item) => ({
        id: item.id,
        nodes: item.nodes.map((node) => node.target),
      })),
    ).toEqual([])
    const friendAudit = await new AxeBuilder({ page: friend })
      .include('.mood-page')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    await writeFile(
      resolve(output, 'circle-accessibility.json'),
      JSON.stringify(friendAudit, null, 2),
    )
    expect(
      friendAudit.violations.map((item) => ({
        id: item.id,
        nodes: item.nodes.map((node) => node.target),
      })),
    ).toEqual([])
    await revoke.click()
    await expect(row.getByRole('button', { name: '分享心情', exact: true })).toBeEnabled()
    expect(await (await friendContext.request.get(sharedPath)).json()).toEqual([])
    await friend.reload()
    await expect(friend.locator('.mood-shared-entry')).toHaveCount(0)
    await editor.getByRole('button', { name: '删除', exact: true }).click()
    await page
      .getByRole('alertdialog', { name: '删除这篇手记？' })
      .getByRole('button', { name: '删除手记', exact: true })
      .click()
    await expect(editor.getByRole('button', { name: '收好今天', exact: true })).toBeEnabled()
  } finally {
    await friendContext.close()
    const remaining = await (
      await page.request.get('/api/mood-journals?month=' + entryDate.slice(0, 7))
    ).json()
    if (remaining.some((item: { id: number }) => item.id === journal.id)) {
      await write(page.request, 'delete', '/api/mood-journals/' + journal.id)
    }
  }
})

test('手机编辑、未保存保护及月份加载失败重试', async ({ page }) => {
  await signIn(page.request)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/mood-journals')
  const editor = page.locator('.mood-editor')
  await expect(editor.getByRole('button', { name: '收好今天', exact: true })).toBeEnabled()
  await editor.getByLabel('想记下的一点缘由', { exact: false }).fill('还没有保存的今天')
  await page.getByRole('button', { name: '上个月', exact: true }).click()
  const confirm = page.getByRole('alertdialog', { name: '放弃未保存的修改？', exact: true })
  await confirm.getByRole('button', { name: '继续编辑', exact: true }).click()
  await expect(editor.getByLabel('想记下的一点缘由', { exact: false })).toHaveValue(
    '还没有保存的今天',
  )
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: resolve(output, 'mobile.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  const audit = await new AxeBuilder({ page })
    .include('.mood-page')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  await writeFile(resolve(output, 'mobile-accessibility.json'), JSON.stringify(audit, null, 2))
  expect(
    audit.violations.map((item) => ({ id: item.id, nodes: item.nodes.map((node) => node.target) })),
  ).toEqual([])
  await page.route('**/api/mood-journals?month=*', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ message: '手记加载暂时失败' }),
    }),
  )
  await page.getByRole('button', { name: '上个月', exact: true }).click()
  await confirm.getByRole('button', { name: '放弃修改', exact: true }).click()
  await expect(page.locator('.mood-error')).toBeVisible()
  await expect(editor.getByRole('button', { name: '收好今天', exact: true })).toBeDisabled()
  await page.unroute('**/api/mood-journals?month=*')
  await page.getByRole('button', { name: '重新加载', exact: true }).click()
  await expect(editor.getByRole('button', { name: '收好今天', exact: true })).toBeEnabled()
})
