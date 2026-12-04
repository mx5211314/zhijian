import { selectOption } from './helpers/select-option'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function token(request: APIRequestContext) {
  const result = await request.get('/api/auth/csrf')
  expect(result).toBeOK()
  return result.json() as Promise<{ headerName: string; token: string }>
}
async function login(request: APIRequestContext) {
  const csrf = await token(request)
  expect(
    await request.post('/api/auth/login', {
      headers: { [csrf.headerName]: csrf.token },
      data: { username: 'demo', password: 'Between2026!' },
    }),
  ).toBeOK()
}
async function register(request: APIRequestContext) {
  const csrf = await token(request)
  expect(
    await request.post('/api/auth/register', {
      headers: { [csrf.headerName]: csrf.token },
      data: {
        username: 'help_' + Date.now(),
        password: 'HelpTest2026!',
        confirmPassword: 'HelpTest2026!',
        displayName: '帮助中心用户',
        invitation: null,
      },
    }),
  ).toBeOK()
}
async function layout(page: Page) {
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 950 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const controls = page.locator(
      '.help-search button, .help-toolbar button, .help-contact .button',
    )
    for (const box of await controls.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().height),
    ))
      expect(box).toBeGreaterThanOrEqual(44)
  }
}

test('匿名帮助搜索、分类、文档阅读与窄屏布局', async ({ page }, testInfo) => {
  await page.goto('/help')
  await expect(page.getByRole('heading', { level: 1, name: '有问题，来这里找答案' })).toBeVisible()
  await expect(page.locator('.help-card')).toHaveCount(8)
  await layout(page)
  await page.screenshot({ path: testInfo.outputPath('help-center-desktop.png'), fullPage: true })
  expect(
    (await new AxeBuilder({ page }).include('.help-page').withTags(['wcag2a', 'wcag2aa']).analyze())
      .violations,
  ).toEqual([])
  await page.getByLabel('搜索帮助').fill('上传失败')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.locator('.help-card')).toHaveCount(2)
  await page.locator('.help-card').filter({ hasText: '照片上传失败怎么办？' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '照片上传失败怎么办？' })).toBeVisible()
  await expect(page.locator('.help-article-body')).toContainText('不要连续重复提交')
  await layout(page)
  await page.getByRole('link', { name: '返回帮助中心' }).click()
  await page.getByLabel('搜索帮助').fill('')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByRole('button', { name: '操作说明', exact: true }).click()
  await expect(page.locator('.help-card')).toHaveCount(3)
  await selectOption(page.getByLabel('帮助分类'), 'FEEDBACK')
  await expect(page.locator('.help-card')).toHaveCount(1)
  await page.getByLabel('搜索帮助').fill('不存在的帮助关键词')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.getByRole('heading', { name: '还没找到对应的说明' })).toBeVisible()
  await page.goto('/help/not-existing-document')
  await expect(page.getByRole('alert')).toContainText('不存在')
})

test('反馈记录来源、浏览器和接口错误编号并支持新类别', async ({ page }) => {
  await register(page.request)
  await page.goto('/profile?private=do-not-collect')
  await page.waitForFunction(() => document.querySelector('a[href="/help"]'))
  const requestId = '3c1229bd-3dd9-40bb-92f8-a6d4139497a1'
  await page.route('**/api/posts?*', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'FORBIDDEN', message: '当前账号没有访问权限', requestId }),
    }),
  )
  await page.getByRole('link', { name: '我们的日常', exact: true }).first().click()
  await expect(page.getByText('当前账号没有访问权限', { exact: false }).first()).toBeVisible()
  await page.getByRole('link', { name: '反馈这个问题', exact: true }).first().click()
  await expect(page.getByLabel('反馈类别')).toContainText('权限')
  const diagnostics = page.getByLabel('问题诊断信息')
  await expect(diagnostics).toContainText('FORBIDDEN')
  await expect(diagnostics).toContainText(requestId)
  await expect(diagnostics).toContainText('Mozilla')
  await expect(diagnostics).not.toContainText('do-not-collect')
  const description = '权限故障完整诊断 ' + Date.now()
  await page.getByLabel('问题描述').fill(description)
  const response = page.waitForResponse(
    (result) => result.url().endsWith('/api/feedback') && result.request().method() === 'POST',
  )
  await page.getByRole('button', { name: '提交反馈', exact: true }).click()
  const body = await (await response).json()
  expect(body.pagePath).toBe('/')
  expect(body.browserInfo).toContain('Mozilla')
  expect(body.requestId).toBe(requestId)
  await expect(page.getByRole('dialog', { name: '权限问题' })).toBeVisible()
  await expect(page.getByRole('dialog').getByLabel('问题诊断信息')).toContainText(requestId)
  await page.unroute('**/api/posts?*')
  await page.getByRole('button', { name: '返回反馈列表' }).click()
  await selectOption(page.getByLabel('反馈类别'), 'UPLOAD_FAILURE')
  await page.getByLabel('问题描述').fill('新上传分类反馈')
  await page.getByRole('button', { name: '提交反馈', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '上传失败' })).toBeVisible()
  await layout(page)
})

test('帮助文档管理、公告更新关联、公开阅读及文档下线', async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  await login(page.request)
  await page.goto('/admin/help')
  await page.getByRole('button', { name: '新建文档' }).click()
  const slug = 'e2e-help-' + Date.now()
  const title = '公告关联帮助 ' + Date.now()
  await page.getByLabel('文档标题', { exact: true }).fill(title)
  await page.getByLabel('文档地址').fill(slug)
  await page.getByLabel('摘要', { exact: true }).fill('帮助中心验收说明')
  await page.getByLabel('说明正文').fill('第一步：打开功能入口。\n\n第二步：确认操作结果。')
  await selectOption(page.getByLabel('发布状态'), 'PUBLISHED')
  await page.getByRole('button', { name: '保存文档' }).click()
  await expect(page.getByText('帮助文档已发布，可在帮助中心阅读。')).toBeVisible()
  await layout(page)
  const visitor = await browser.newContext({ baseURL })
  try {
    const reader = await visitor.newPage()
    await reader.goto('/help/' + slug)
    await expect(reader.getByRole('heading', { level: 1 })).toHaveText(title)
    const csrf = await token(page.request)
    const article = (await (await page.request.get('/api/admin/help')).json()).find(
      (item: { slug: string }) => item.slug === slug,
    )
    const content = {
      title: '公告帮助关联验收 ' + Date.now(),
      summary: '点击文档查看使用方法',
      body: '功能已更新，请阅读对应帮助文档。',
      kind: 'UPDATE',
      occurredOn: '2026-11-27',
      historical: false,
    }
    const created = await page.request.post('/api/admin/announcements', {
      headers: { [csrf.headerName]: csrf.token },
      data: { content, requestKey: crypto.randomUUID() },
    })
    expect(created).toBeOK()
    const announcement = await created.json()
    expect(
      await page.request.post('/api/admin/announcements/' + announcement.id + '/publish', {
        headers: { [csrf.headerName]: csrf.token },
        data: { revision: announcement.revision },
      }),
    ).toBeOK()
    await page.goto('/admin')
    const card = page.locator('[data-admin-announcement-id="' + announcement.id + '"]')
    await card.getByRole('button', { name: '编辑公告' }).click()
    const editor = page.getByRole('dialog', { name: '编辑公告', exact: true })
    await selectOption(editor.getByLabel('关联帮助文档（选填）'), String(article.id))
    await editor.getByRole('button', { name: '保存修改' }).click()
    await expect(editor).not.toBeVisible()
    const anonymousAnnouncement = await reader.request.get('/api/announcements/' + announcement.id)
    expect(anonymousAnnouncement.status()).toBe(401)
    await page.goto('/notifications?announcement=' + announcement.id)
    const link = page.locator('.announcement-help-link')
    await expect(link).toContainText(title)
    await link.click()
    await expect(page).toHaveURL(new RegExp('/help/' + slug + '$'))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
    await page.setViewportSize({ width: 390, height: 900 })
    await page.screenshot({ path: testInfo.outputPath('help-document-mobile.png'), fullPage: true })
    await page.goto('/admin/help')
    await page.getByRole('button').filter({ hasText: title }).click()
    await selectOption(page.getByLabel('发布状态'), 'DRAFT')
    await page.getByRole('button', { name: '保存文档' }).click()
    await expect(page.getByText('已保存为草稿，公开帮助中心不会展示。')).toBeVisible()
    expect((await reader.request.get('/api/help/' + slug)).status()).toBe(404)
    const updated = await (await page.request.get('/api/announcements/' + announcement.id)).json()
    expect(updated.helpArticle ?? null).toBeNull()
    await register(reader.request)
    await reader.goto('/admin/help')
    await expect(reader).toHaveURL(/\/profile\?adminDenied=1$/)
  } finally {
    await visitor.close()
  }
})
