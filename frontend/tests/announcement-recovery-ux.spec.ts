import { selectOption } from './helpers/select-option'
import { expect, test, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'

const historyEntries = JSON.parse(
  readFileSync(new URL('../../docs/announcement-history.json', import.meta.url), 'utf8'),
) as { sourceKey: string; content: Record<string, unknown> }[]

async function login(request: APIRequestContext) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  await expect(
    await request.post('/api/auth/login', {
      headers: { [csrf.headerName]: csrf.token },
      data: { username: 'demo', password: 'Between2026!' },
    }),
  ).toBeOK()
}

test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5174')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await login(page.request)
})

test('历史核对遍历全部管理页，失败可重试，撤回记录仍计入已有且不重复导入', async ({ page }) => {
  let fail = true,
    imports = 0
  const sources = historyEntries.map((entry, index) => ({
    ...entry.content,
    id: 900 + index,
    sourceKey: entry.sourceKey,
    revision: 2,
    status: index === 0 ? 'WITHDRAWN' : 'PUBLISHED',
    updatedAt: '2026-11-25T08:00:00Z',
    publishedAt: '2026-11-25T08:00:00Z',
  }))
  await page.route('**/api/admin/announcements/import-history', async (route) => {
    imports++
    await route.fulfill({ json: { imported: 0, skipped: sources.length, ids: [] } })
  })
  await page.route(/\/api\/admin\/announcements(?:\?|$)/, async (route) => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor')
    if (cursor && fail) {
      await route.fulfill({ status: 500, json: { message: '历史来源核对暂时失败' } })
      return
    }
    await route.fulfill({
      json: {
        items: cursor ? sources.slice(5) : sources.slice(0, 5),
        nextCursor: cursor ? null : 904,
      },
    })
  })
  await page.goto('/admin')
  await expect(page.getByRole('alert')).toContainText('历史来源核对暂时失败')
  await expect(page.locator('.admin-history-import')).toContainText('尚未完成核对')
  await expect(page.locator('.admin-history-import')).not.toContainText('已补齐')
  fail = false
  await page.getByRole('button', { name: '重试核对', exact: true }).click()
  await expect(page.locator('.admin-history-import')).toContainText(
    '已存在 ' + sources.length + ' 条，待补录 0 条',
  )
  await expect(page.locator('.admin-history-import')).toContainText('其中 1 条未发布')
  await page.getByRole('button', { name: '重新核对', exact: true }).click()
  await expect(page.getByRole('button', { name: '重新核对', exact: true })).toBeEnabled()
  expect(imports).toBe(0)
})

test('站内日历支持年月、闰日、键盘和今天边界，窄屏选择后原值正确保存', async ({
  page,
}, testInfo) => {
  let saved: Record<string, unknown> | undefined
  await page.route('**/api/admin/announcements', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    saved = route.request().postDataJSON().content
    await route.fulfill({
      json: {
        ...saved,
        id: 9900,
        status: 'DRAFT',
        revision: 1,
        updatedAt: new Date().toISOString(),
      },
    })
  })
  await page.goto('/admin')
  await page.getByRole('button', { name: '新建公告', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '写一条公告', exact: true })
  const trigger = editor.getByRole('button', { name: /^功能 \/ 公告日期/ })
  const calendar = editor.getByRole('group', { name: '功能 / 公告日期选择器', exact: true })
  await editor.getByLabel('公告标题', { exact: true }).fill('日历交互验证')
  await editor
    .getByLabel('公告正文', { exact: true })
    .fill('日期按日历字符串保存，跨时区保持同一天。')
  await trigger.click()
  await expect(calendar).toBeVisible()
  await expect(calendar.getByRole('button', { name: '下个月', exact: true })).toBeDisabled()
  await selectOption(calendar.getByLabel('选择年份', { exact: true }), '2024')
  await selectOption(calendar.getByLabel('选择月份', { exact: true }), '1')
  const leap = calendar.getByRole('gridcell', { name: '2024年2月29日', exact: true })
  await leap.focus()
  await page.keyboard.press('ArrowRight')
  await expect(calendar.getByRole('gridcell', { name: '2024年3月1日', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(trigger).toContainText('2024年2月29日')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await page.keyboard.press('Escape')
  await expect(calendar).toHaveCount(0)
  await expect(editor).toBeVisible()
  await expect(trigger).toBeFocused()
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await trigger.click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
      true,
    )
    const box = (await calendar.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    const day = calendar.getByRole('gridcell', { name: '2024年2月29日', exact: true })
    await day.scrollIntoViewIfNeeded()
    await calendar.screenshot({ path: testInfo.outputPath('calendar-' + width + '.png') })
    await page.keyboard.press('Escape')
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await trigger.click()
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
  await calendar.getByRole('button', { name: '今天', exact: true }).click()
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
  await expect(editor).not.toBeVisible()
  expect(saved?.occurredOn).toBe(today)
})

test('邮件引导区分发信和收件邮箱，预填不覆盖已存设置，失败不假启用', async ({ page }, testInfo) => {
  const original = {
    enabled: false,
    configured: true,
    host: 'smtp.qq.com',
    port: 587,
    security: 'STARTTLS',
    username: 'smtp-account@example.test',
    from: 'website@example.test',
    canConfigureLocally: true,
  }
  const submitted: Record<string, unknown>[] = []
  await page.route('**/api/admin/mail', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: original })
    submitted.push(route.request().postDataJSON())
    return route.fulfill({
      status: 400,
      json: { message: '邮件服务连接或授权校验未通过，原配置没有更改。' },
    })
  })
  await page.goto('/admin?section=mail')
  const panel = page.getByRole('region', { name: '邮件服务配置', exact: true })
  await expect(panel.getByRole('heading', { name: '邮箱找回密码', exact: true })).toBeVisible()
  await expect(panel.locator('.admin-state')).toHaveText('已配置，未开启')
  await expect(panel.getByLabel('发信账号', { exact: true })).toHaveValue(original.username)
  await expect(panel.getByLabel('端口', { exact: true })).toHaveValue('587')
  await expect(panel.getByLabel('加密方式', { exact: true })).toContainText('STARTTLS（通常 587）')
  await panel.getByLabel('网站发信邮箱', { exact: true }).fill('changed@example.test')
  await expect(panel.getByLabel('发信账号', { exact: true })).toHaveValue(original.username)
  await selectOption(panel.getByLabel('发信邮箱服务商', { exact: true }), 'custom')
  await selectOption(panel.getByLabel('发信邮箱服务商', { exact: true }), 'qq')
  await panel.locator('.mail-advanced summary').click()
  await expect(panel.getByLabel('SMTP 主机', { exact: true })).toHaveValue('smtp.qq.com')
  await expect(panel.getByLabel('端口', { exact: true })).toHaveValue('465')
  await expect(panel.getByLabel('加密方式', { exact: true })).toContainText('隐式 TLS（通常 465）')
  await expect(panel.getByLabel('发信账号', { exact: true })).toHaveValue('changed@example.test')
  await panel.locator('.mail-authorization-help summary').click()
  await expect(panel.getByRole('link', { name: /QQ 邮箱官方帮助/ })).toBeVisible()
  await expect(panel.getByRole('link', { name: /去绑定我的邮箱/ })).toHaveAttribute(
    'href',
    '/security',
  )
  await expect(panel.getByRole('link', { name: /查看邮箱找回页/ })).toHaveAttribute(
    'href',
    '/recover/email',
  )
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
  await page.setViewportSize({ width: 1280, height: 1000 })
  await panel.screenshot({ path: testInfo.outputPath('mail-setup-guide.png') })
  await panel.getByLabel('发信邮箱授权码', { exact: true }).fill('test-only-authorization')
  await panel.getByLabel('当前管理员密码', { exact: true }).fill('test-only-password')
  await panel.getByRole('button', { name: '验证并开启邮箱验证码', exact: true }).click()
  await expect(panel.getByRole('alert')).toContainText('原配置没有更改')
  await expect(panel.locator('.admin-state')).toHaveText('已配置，未开启')
  expect(submitted).toHaveLength(1)
  expect(submitted[0]).toMatchObject({
    enabled: true,
    host: 'smtp.qq.com',
    port: 465,
    security: 'TLS',
    username: 'changed@example.test',
    from: 'changed@example.test',
  })
})
