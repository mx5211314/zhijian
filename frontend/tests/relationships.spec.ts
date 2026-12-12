import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const output = resolve('../runtime/relationships-validation-20261127')
async function write(request: APIRequestContext, method: 'post' | 'put' | 'delete', path: string, data?: unknown) {
  const token = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { data, headers: { [token.headerName]: token.token } })
  expect(response.ok(), await response.text()).toBeTruthy()
  const text = await response.text(); return text ? JSON.parse(text) : undefined
}
async function login(request: APIRequestContext, username = 'demo') { await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' }) }
async function fixture(request: APIRequestContext, name: string, friend = true) {
  const people: { id: number; displayName: string }[] = await (await request.get('/api/relationship-archives/people')).json()
  const circle = (await (await request.get('/api/circles')).json()).find((c: { name: string }) => c.name === '周末出逃计划')
  const lin = people.find(p => p.displayName.includes('林'))
  expect(lin).toBeTruthy()
  const archive = await write(request, 'post', '/api/relationship-archives', { friendName: name, friendUserId: friend ? lin!.id : null, firstMetOn: '2016-09-01', firstMetPlace: '第一次见面的老教室', meetingVisibility: 'PRIVATE', revision: 0 })
  return { archive, lin: lin!, circle }
}
async function noOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({ window: innerWidth, document: document.documentElement.scrollWidth, main: document.querySelector('.relationship-page')?.scrollWidth }))
  expect(dimensions.document, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.window)
}

test('个人入口、新建初识、共同经历和朋友偏好、回忆列表、编辑及删除', async ({ page }) => {
  await login(page.request)
  await page.goto('/profile')
  await page.locator('.profile-tools-compact > summary').click()
  await page.locator('main').getByRole('link', { name: /关系档案/ }).click()
  await expect(page.getByRole('heading', { name: '关系档案', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '新建朋友档案' }).click()
  const dialog = page.getByRole('dialog', { name: '为朋友建一份档案' })
  await dialog.getByLabel('朋友的称呼', { exact: true }).fill('流程验收 · 老朋友')
  await dialog.getByLabel('第一次认识的日期').fill('2016-09-01')
  await dialog.getByLabel('第一次认识的地点').fill('那间老教室')
  await expect(dialog.getByLabel('初识信息可见范围')).toContainText('只自己可见')
  await dialog.getByRole('button', { name: '保存档案', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByRole('heading', { name: '流程验收 · 老朋友' })).toBeVisible()
  await page.getByRole('button', { name: '添加共同经历', exact: true }).click()
  const entry = page.getByRole('dialog', { name: '添加共同经历' })
  await entry.getByLabel('经历标题').fill('一起走过的河堤')
  await entry.getByLabel('想记住的细节').fill('风很轻，我们聊了很久。')
  await entry.getByLabel('经历日期').fill('2020-04-12')
  await entry.getByLabel('经历地点').fill('家附近的河边')
  await entry.getByRole('button', { name: '保存这条内容' }).click()
  await expect(page.locator('.relationship-entry')).toContainText('一起走过的河堤')
  await page.getByRole('button', { name: '朋友偏好', exact: true }).click()
  await page.getByRole('button', { name: '添加朋友偏好' }).click()
  const pref = page.getByRole('dialog', { name: '添加朋友偏好' })
  await pref.getByLabel('偏好类别').fill('音乐')
  await pref.getByLabel('偏好名称').fill('循环播放的晚风')
  await pref.getByLabel('想记住的细节').fill('更喜欢现场版')
  await pref.getByRole('button', { name: '保存这条内容' }).click()
  await expect(pref).not.toBeVisible()
  await expect(page.locator('.relationship-entry')).toContainText('更喜欢现场版')
  await page.getByRole('button', { name: '回忆列表', exact: true }).click()
  await expect(page.locator('.relationship-memory-list')).toContainText('第一次认识')
  await expect(page.locator('.relationship-memory-list')).toContainText('一起走过的河堤')
  await page.getByRole('button', { name: '编辑朋友档案' }).click()
  const edit = page.getByRole('dialog', { name: '编辑朋友档案' })
  await edit.getByLabel('朋友的称呼', { exact: true }).fill('已经改好的称呼')
  await edit.getByRole('button', { name: '保存档案' }).click()
  await expect(page.getByRole('heading', { name: '已经改好的称呼' })).toBeVisible()
  await page.getByRole('button', { name: '删除档案', exact: true }).click()
  await page.getByRole('alertdialog', { name: '删除这份关系档案？' }).getByRole('button', { name: '删除档案' }).click()
  await expect(page).toHaveURL(/\/relationships$/)
  await expect(page.locator('.relationship-person').filter({ hasText: '已经改好的称呼' })).toHaveCount(0)
})

test('朋友分享只显示授权条目，撤回后立即消失，第三人不能访问', async ({ page, browser, baseURL }) => {
  await login(page.request)
  const { archive, lin } = await fixture(page.request, '分享权限验收')
  await write(page.request, 'post', '/api/relationship-archives/' + archive.id + '/entries', { kind: 'PREFERENCE', category: '食物', title: '仅自己知道的口味', body: '这段文字绝不能到朋友页面', occurredOn: null, location: '', postId: null, visibility: 'PRIVATE', revision: 0 })
  const friend = await browser.newContext({ baseURL }), stranger = await browser.newContext({ baseURL })
  try {
    await login(friend.request, 'xiaolin'); await login(stranger.request, 'ayu')
    expect((await friend.request.get('/api/relationship-archives/' + archive.id)).status()).toBe(404)
    expect((await stranger.request.get('/api/relationship-archives/received/' + archive.id)).status()).toBe(404)
    await page.goto('/relationships/' + archive.id)
    await page.getByRole('button', { name: '朋友偏好', exact: true }).click()
    await page.getByRole('button', { name: '添加朋友偏好' }).click()
    const editor = page.getByRole('dialog', { name: '添加朋友偏好' })
    await editor.getByLabel('偏好名称').fill('分享给你的那杯拿铁')
    await editor.getByLabel('想记住的细节').fill('少糖，加一份桂花')
    await selectOption(editor.getByLabel('这条内容可见范围'), 'FRIEND')
    await editor.getByRole('button', { name: '保存这条内容' }).click()
    await expect(editor).not.toBeVisible()
    const other = await friend.newPage()
    await other.goto('/relationships?view=received')
    await other.locator('.relationship-person[href="/relationships/shared/' + archive.id + '"]').click()
    await expect(other.locator('.relationship-entry')).toContainText('少糖，加一份桂花')
    await expect(other.locator('.relationship-detail')).not.toContainText('这段文字绝不能到朋友页面')
    await expect(other.locator('.relationship-detail')).not.toContainText('第一次见面的老教室')
    const projection = await (await friend.request.get('/api/relationship-archives/received/' + archive.id)).json()
    expect(projection).not.toHaveProperty('friendName'); expect(projection).not.toHaveProperty('friendUserId')
    expect(projection.entries).toHaveLength(1)
    expect((await (await page.request.get('/api/relationship-archives/' + archive.id)).json()).friendUserId).toBe(lin.id)
    await page.getByRole('button', { name: '编辑：分享给你的那杯拿铁', exact: true }).click()
    const edit = page.getByRole('dialog', { name: '编辑朋友偏好' })
    await selectOption(edit.getByLabel('这条内容可见范围'), 'PRIVATE')
    await edit.getByRole('button', { name: '保存这条内容' }).click()
    await expect(edit).not.toBeVisible()
    expect((await friend.request.get('/api/relationship-archives/received/' + archive.id)).status()).toBe(404)
    await other.reload(); await expect(other.locator('.relationship-detail')).not.toContainText('少糖，加一份桂花')
  } finally { await friend.close(); await stranger.close(); await write(page.request, 'delete', '/api/relationship-archives/' + archive.id) }
})

test('共同参与记录、从原记录记入经历和原记录详情', async ({ page, browser, baseURL }) => {
  await login(page.request)
  const { archive, circle } = await fixture(page.request, '共同记录验收')
  const friend = await browser.newContext({ baseURL })
  const title = '那次海边的日出 ' + randomUUID().slice(0, 8)
  let recordId: number | undefined
  try {
    await login(friend.request, 'xiaolin')
    const record = await write(page.request, 'post', '/api/posts', { kind: 'MEMORY', visibility: 'CIRCLE', circleId: circle.id, title, body: '为了看日出起了大早', occurredOn: '2020-05-02', timeLabel: '', location: '海边', linkUrl: '', mediaIds: [] })
    recordId = record.id
    await write(friend.request, 'post', '/api/posts/' + record.id + '/comments', { body: '我记得那天的风！' })
    await page.goto('/relationships/' + archive.id)
    await page.getByRole('button', { name: '共同记录', exact: true }).click()
    const card = page.locator('.relationship-entry').filter({ hasText: title })
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: '记入共同经历' }).click()
    const editor = page.getByRole('dialog', { name: '添加共同经历' })
    await expect(editor.getByLabel('经历标题')).toHaveValue(title)
    await editor.getByLabel('想记住的细节').fill('我一直记得那天清晨的颜色')
    await editor.getByRole('button', { name: '保存这条内容' }).click()
    await expect(editor).not.toBeVisible()
    await page.locator('.relationship-record-link').filter({ hasText: title }).click()
    await expect(page.getByRole('dialog').filter({ hasText: '为了看日出起了大早' })).toBeVisible()
  } finally { await friend.close(); if (recordId) await write(page.request, 'delete', '/api/posts/' + recordId); await write(page.request, 'delete', '/api/relationship-archives/' + archive.id) }
})

test('未保存保护、写入失败保留输入、列表失败与详情重试', async ({ page }) => {
  await login(page.request)
  const { archive } = await fixture(page.request, '错误恢复验收', false)
  try {
    await page.goto('/relationships/' + archive.id)
    await page.getByRole('button', { name: '编辑朋友档案' }).click()
    const editor = page.getByRole('dialog', { name: '编辑朋友档案' })
    await editor.getByLabel('朋友的称呼', { exact: true }).fill('还没有保存的称呼')
    await editor.getByRole('button', { name: '取消', exact: true }).click()
    await page.getByRole('alertdialog', { name: '放弃未保存的修改？' }).getByRole('button', { name: '继续编辑' }).click()
    await expect(editor.getByLabel('朋友的称呼', { exact: true })).toHaveValue('还没有保存的称呼')
    const path = '**/api/relationship-archives/' + archive.id
    await page.route(path, route => route.request().method() === 'PUT' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: '保存暂时失败，请重试' }) }) : route.continue())
    await editor.getByRole('button', { name: '保存档案' }).click()
    await expect(editor.getByRole('alert')).toContainText('保存暂时失败')
    await expect(editor.getByLabel('朋友的称呼', { exact: true })).toHaveValue('还没有保存的称呼')
    await page.unroute(path)
    await editor.getByRole('button', { name: '保存档案' }).click()
    await expect(editor).not.toBeVisible()
    await page.route(path, route => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: '暂时无法读取这份档案' }) }))
    await page.reload()
    await expect(page.locator('.relationship-detail').getByRole('alert')).toContainText('暂时无法读取')
    await page.unroute(path); await page.getByRole('button', { name: '重新打开档案' }).click()
    await expect(page.getByRole('heading', { name: '还没有保存的称呼' })).toBeVisible()
    await page.route('**/api/relationship-archives?*', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: '列表暂时无法加载' }) }))
    await page.getByRole('link', { name: '返回朋友列表' }).click()
    await page.getByRole('textbox', { name: '搜索朋友', exact: true }).fill('不存在的查询')
    await page.getByRole('button', { name: '搜索朋友', exact: true }).click()
    await expect(page.locator('.relationship-index').getByRole('alert')).toContainText('列表暂时无法加载')
    await page.unroute('**/api/relationship-archives?*'); await page.getByRole('button', { name: '重试列表' }).click()
    await expect(page.locator('.relationship-index').getByRole('alert')).toHaveCount(0)
  } finally { await write(page.request, 'delete', '/api/relationship-archives/' + archive.id) }
})

for (const width of [320, 390, 430, 1440]) {
  test(`${width}px 档案和表单布局、触摸目标与可访问性`, async ({ page }) => {
    await login(page.request)
    const { archive } = await fixture(page.request, '布局验收 · 想念的朋友与那些共同经历', false)
    await write(page.request, 'post', '/api/relationship-archives/' + archive.id + '/entries', { kind: 'EXPERIENCE', category: '', title: '一起骑车去江边看落日', body: '穿过街巷，等到了那一天很漂亮的晚霞。'.repeat(4), occurredOn: '2022-10-05', location: '河堤边的小路', postId: null, visibility: 'PRIVATE', revision: 0 })
    try {
      await page.setViewportSize({ width, height: 900 }); await page.goto('/relationships/' + archive.id)
      await expect(page.locator('.relationship-entry')).toBeVisible(); await noOverflow(page)
      const targets = await page.locator('.relationship-page button:visible, .relationship-page a:visible').evaluateAll(nodes => nodes.map(node => ({ text: node.textContent?.trim() || node.getAttribute('aria-label'), height: node.getBoundingClientRect().height })).filter(node => node.height < 43.5))
      expect(targets).toEqual([])
      const audit = await new AxeBuilder({ page }).include('.relationship-page').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      await mkdir(output, { recursive: true }); await writeFile(resolve(output, 'accessibility-' + width + '.json'), JSON.stringify(audit, null, 2))
      expect(audit.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([])
      if (width === 1440 || width === 390) await page.screenshot({ path: resolve(output, 'archive-' + width + '.png'), fullPage: true })
      await page.getByRole('button', { name: '编辑朋友档案' }).click()
      const dialog = page.getByRole('dialog', { name: '编辑朋友档案' })
      await expect(dialog).toBeVisible(); await noOverflow(page)
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
      const formAudit = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      expect(formAudit.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([])
      await dialog.getByRole('button', { name: '取消', exact: true }).click()
    } finally { await write(page.request, 'delete', '/api/relationship-archives/' + archive.id) }
  })
}
