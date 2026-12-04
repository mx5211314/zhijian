import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import type { Draft, DraftCollaboration } from '../src/types'

const baseURL = 'http://127.0.0.1:5193'
const resultDirectory = '../runtime/collaborative-writing-validation-20261126'
async function write(
  request: APIRequestContext,
  method: 'post' | 'put',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
}
async function login(request: APIRequestContext, username = 'demo') {
  await expect(
    await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' }),
  ).toBeOK()
}
async function friend(browser: Browser, username = 'xiaolin') {
  const context = await browser.newContext({ baseURL })
  await login(context.request, username)
  return context
}
async function fixture(request: APIRequestContext) {
  const circle = (await (await request.get('/api/circles')).json()).find(
    (row: { name: string }) => row.name === '周末出逃计划',
  )
  const members = await (await request.get('/api/circles/' + circle.id + '/members')).json()
  const invited = members.find(
    (row: { user: { username: string } }) => row.user.username === 'xiaolin',
  ).user
  const response = await write(request, 'post', '/api/drafts', {
    revision: 0,
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '一起去海边 ' + randomUUID().slice(0, 8),
    body: '出发时天空刚好放晴。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
    mentionUserIds: [],
  })
  await expect(response).toBeOK()
  return { draft: (await response.json()) as Draft, circleId: circle.id as number, invited }
}
async function create(request: APIRequestContext) {
  const item = await fixture(request)
  const response = await write(request, 'post', '/api/drafts/collaboration/from/' + item.draft.id, {
    collaboratorIds: [item.invited.id],
  })
  await expect(response).toBeOK()
  return { ...item, collaboration: (await response.json()) as DraftCollaboration }
}
async function add(page: Page, title: string) {
  await page.getByLabel('新增故事分段').fill(title)
  await page.getByRole('button', { name: '添加', exact: true }).click()
  const section = page
    .locator('[data-section-id]')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
  await expect(section).toBeVisible()
  await expect(section.getByLabel('分段正文', { exact: true })).toHaveCSS('border-top-width', '1px')
  await expect(section.getByLabel('分段正文', { exact: true })).toHaveCSS(
    'border-top-style',
    'solid',
  )
  return section
}
test.beforeEach(async ({ page }) => {
  await login(page.request)
})

test('作者邀请、圈友认领和建议、作者采纳并确认发布', async ({ page, browser }) => {
  const { draft, circleId, invited } = await fixture(page.request)
  const other = await friend(browser)
  try {
    await page.goto('/drafts')
    await page.getByRole('link', { name: '共同回忆协作', exact: true }).click()
    await selectOption(page.getByLabel('选择共同回忆草稿'), String(draft.id))
    await expect(page.getByRole('checkbox', { name: /阿寻/ })).toHaveCount(0)
    await page.getByRole('checkbox', { name: /小林/ }).check()
    await page.getByRole('button', { name: '创建协作空间', exact: true }).click()
    await expect(page).toHaveURL(new RegExp('/draft-collaborations/[0-9]+$'))
    const url = page.url()
    const section = await add(page, '抵达海边')
    const peer = await other.newPage()
    await peer.goto(url)
    await expect(peer.getByLabel('新增故事分段')).toHaveCount(0)
    await expect(peer.getByRole('button', { name: '发布到圈子', exact: true })).toHaveCount(0)
    await peer.getByRole('button', { name: '认领这一段', exact: true }).click()
    await peer.getByLabel('分段正文', { exact: true }).fill('海风里传来大家的笑声。')
    await peer.getByRole('button', { name: '保存分段', exact: true }).click()
    await expect(peer.getByRole('status').filter({ hasText: '分段已保存' })).toBeVisible()
    await peer.getByLabel(/也可以提交修改建议/).fill('海风裹着笑声，大家沿着沙滩慢慢走。')
    await peer.getByLabel('建议说明（可选）', { exact: true }).fill('补上散步的细节。')
    await peer.getByRole('button', { name: '提交建议', exact: true }).click()
    await expect(peer.getByLabel(/也可以提交修改建议/)).toHaveValue('')
    await expect(peer.getByLabel('建议说明（可选）', { exact: true })).toHaveValue('')
    expect((await other.request.get('/api/drafts/' + draft.id)).status()).toBe(404)
    await page.getByRole('button', { name: '刷新协作内容', exact: true }).click()
    await expect(page.getByRole('button', { name: '发布到圈子', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: '采纳建议', exact: true }).click()
    await expect(section.getByLabel('分段正文', { exact: true })).toHaveValue(
      '海风裹着笑声，大家沿着沙滩慢慢走。',
    )
    await expect(page.locator('[data-publish-preview]')).toContainText('海风裹着笑声')
    await mkdir(resultDirectory, { recursive: true })
    await page.screenshot({ path: resultDirectory + '/collaboration-desktop.png', fullPage: true })
    await page.getByRole('button', { name: '发布到圈子', exact: true }).click()
    await page
      .getByRole('alertdialog', { name: '发布这份共同回忆？' })
      .getByRole('button', { name: '确认发布', exact: true })
      .click()
    await expect(page).toHaveURL(new RegExp('/circles/' + circleId + '$'))
    const records = await (await page.request.get('/api/posts?circleId=' + circleId)).json()
    const matches = records.items.filter((post: { title: string }) => post.title === draft.title)
    expect(matches).toHaveLength(1)
    expect(matches[0].body).toContain('海风裹着笑声')
    expect(matches[0].visibility).toBe('CIRCLE')
    expect((await page.request.get('/api/drafts/' + draft.id)).status()).toBe(404)
    expect(invited.id).toBeTruthy()
  } finally {
    await other.close()
  }
})

test('保存和刷新保留其他分段文字，版本冲突保留本机输入', async ({ page }) => {
  const { collaboration } = await create(page.request)
  await page.goto('/draft-collaborations/' + collaboration.id)
  const first = await add(page, '出发'),
    second = await add(page, '回程')
  await first.getByLabel('分段正文', { exact: true }).fill('本机出发文字')
  await second.getByLabel('分段正文', { exact: true }).fill('尚未保存的回程文字')
  await first.getByRole('button', { name: '保存分段', exact: true }).click()
  await expect(second.getByLabel('分段正文', { exact: true })).toHaveValue('尚未保存的回程文字')
  await page.getByRole('button', { name: '刷新协作内容', exact: true }).click()
  await expect(second.getByLabel('分段正文', { exact: true })).toHaveValue('尚未保存的回程文字')
  await expect(page.getByRole('button', { name: '发布到圈子', exact: true })).toBeDisabled()
  await page.getByRole('link', { name: '返回协作列表', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '离开协作写作？' })
    .getByRole('button', { name: '继续写', exact: true })
    .click()
  await expect(page).toHaveURL(new RegExp('/draft-collaborations/' + collaboration.id + '$'))
  const latest = (await (
    await page.request.get('/api/drafts/collaboration/' + collaboration.id)
  ).json()) as DraftCollaboration
  const target = latest.sections.find((item) => item.title === '回程')!
  await expect(
    await write(
      page.request,
      'put',
      '/api/drafts/collaboration/' + collaboration.id + '/sections/' + target.id,
      { revision: target.revision, body: '其他页面保存的最新版' },
    ),
  ).toBeOK()
  await second.getByRole('button', { name: '保存分段', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('协作内容已更新')
  await expect(second.getByLabel('分段正文', { exact: true })).toHaveValue('尚未保存的回程文字')
  await page.getByRole('button', { name: '刷新协作内容', exact: true }).click()
  await expect(second).toContainText('本机文字已保留')
  await second.getByRole('button', { name: '使用最新版', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '使用服务器最新正文？' })
    .getByRole('button', { name: '使用最新版', exact: true })
    .click()
  await expect(second.getByLabel('分段正文', { exact: true })).toHaveValue('其他页面保存的最新版')
})

test('旧发布预览被拒绝，刷新后才能确认最新正文，窄屏无横向溢出', async ({ page }) => {
  const { collaboration } = await create(page.request)
  await page.goto('/draft-collaborations/' + collaboration.id)
  const section = await add(page, '沿着海岸走')
  await section.getByLabel('分段正文', { exact: true }).fill('初版海岸正文')
  await section.getByRole('button', { name: '保存分段', exact: true }).click()
  await expect(page.getByRole('button', { name: '发布到圈子', exact: true })).toBeEnabled()
  const current = (await (
    await page.request.get('/api/drafts/collaboration/' + collaboration.id)
  ).json()) as DraftCollaboration
  await expect(
    await write(
      page.request,
      'put',
      '/api/drafts/collaboration/' + collaboration.id + '/sections/' + current.sections[0]!.id,
      { revision: current.sections[0]!.revision, body: '预览后更新的海岸正文' },
    ),
  ).toBeOK()
  await page.getByRole('button', { name: '发布到圈子', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确认发布', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('协作内容已更新')
  await page.getByRole('button', { name: '刷新协作内容', exact: true }).click()
  await expect(page.locator('[data-publish-preview]')).toContainText('预览后更新的海岸正文')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true)
  await page.screenshot({ path: resultDirectory + '/collaboration-mobile.png', fullPage: true })
})

test('未邀请的同圈用户看不到协作正文和操作入口', async ({ page, browser }) => {
  const { collaboration } = await create(page.request)
  const outsider = await friend(browser, 'ayu')
  try {
    const peer = await outsider.newPage()
    await peer.goto('/draft-collaborations/' + collaboration.id)
    await expect(peer.getByRole('alert')).toContainText('没有访问权限')
    await expect(peer.getByLabel('分段正文', { exact: true })).toHaveCount(0)
    await expect(peer.getByRole('heading', { name: collaboration.draftTitle })).toHaveCount(0)
  } finally {
    await outsider.close()
  }
})
