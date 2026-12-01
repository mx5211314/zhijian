import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'

async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf', { timeout: 5000 })).json()
  return request[method](path, {
    headers: { [csrf.headerName]: csrf.token },
    data,
    timeout: 5000,
  })
}

async function bestEffortWrite(
  request: APIRequestContext,
  method: 'post' | 'put' | 'delete',
  path: string,
) {
  try {
    await write(request, method, path)
  } catch {
    // 隔离服务退出时，清理请求可能不可达，不应掩盖主体断言。
  }
}

async function create(request: APIRequestContext, path: string, data: unknown) {
  const response = await write(request, 'post', path, data)
  await expect(response).toBeOK()
  return response.json()
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
}

test('新人欢迎页支持管理员编辑、成员自愿介绍与撤下，手机宽度不溢出', async ({ page }, testInfo) => {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await create(page.request, '/api/auth/login', {
    username: 'demo',
    password: 'Between2026!',
  })

  let circleId: number | undefined
  let postId: number | undefined
  try {
    const circle = await create(page.request, '/api/circles', {
      name: '欢迎页验证 ' + randomUUID().slice(0, 8),
      description: '只用于浏览器验证的临时圈子。',
      coverKey: 'forest',
    })
    circleId = circle.id
    const post = await create(page.request, '/api/posts', {
      kind: 'NOTE',
      visibility: 'CIRCLE',
      circleId,
      title: '周末一起散步',
      body: '带上相机，沿河边慢慢走。',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    })
    postId = post.id

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/circles/' + circleId)
    await page.getByRole('link', { name: /新人欢迎页/ }).click()
    await expect(page).toHaveURL(/\/circles\/\d+\/welcome$/)
    await expect(page.getByRole('heading', { name: '欢迎来到这里', exact: true })).toBeVisible()

    await page.getByRole('button', { name: '编辑欢迎页', exact: true }).click()
    await page.getByLabel('欢迎标题', { exact: true }).fill('欢迎来到我们的周末')
    await page
      .getByLabel('欢迎介绍 · 圈子的来历', { exact: true })
      .fill('这是浏览器验证的临时欢迎介绍。')
    await page.getByLabel('大家之间的关系', { exact: true }).fill('一起散步的朋友。')
    await page.getByLabel('圈内约定', { exact: true }).fill('分享前先征求同意。')
    await page.getByLabel('查找本圈记录', { exact: true }).fill('周末')
    await page.getByRole('button', { name: '查找记录', exact: true }).click()
    await expect(
      page.getByRole('button', { name: '选入精选 周末一起散步', exact: true }),
    ).toBeVisible()
    await page.getByRole('button', { name: '选入精选 周末一起散步', exact: true }).click()
    await page.getByRole('button', { name: '保存欢迎页', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: '欢迎来到我们的周末', exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: '周末一起散步' })).toBeVisible()

    await page.getByRole('button', { name: '写张自我介绍卡', exact: true }).click()
    await page.getByLabel('圈内称呼', { exact: true }).fill('临时测试成员')
    await page.getByLabel('关于我（选填）', { exact: true }).fill('只用于隔离环境验证流程。')
    await page.getByLabel('兴趣与爱好（选填）', { exact: true }).fill('散步')
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: '发布介绍卡', exact: true }).click()
    await expect(page.locator('.welcome-mine')).toContainText('临时测试成员')
    await expect(page.locator('[data-introduction-id]')).toHaveCount(1)

    await page.getByRole('button', { name: '撤下我的介绍', exact: true }).click()
    const confirmation = page.getByRole('alertdialog', { name: '撤下自己的介绍卡？', exact: true })
    await expect(confirmation).toBeVisible()
    await confirmation.getByRole('button', { name: '撤下介绍卡', exact: true }).click()
    await expect(page.getByRole('button', { name: '写张自我介绍卡', exact: true })).toBeVisible()
    await expect(page.locator('[data-introduction-id]')).toHaveCount(0)

    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 })
      await noOverflow(page)
    }
    await page.setViewportSize({ width: 1440, height: 960 })
    await page.screenshot({
      path: testInfo.outputPath('circle-welcome-desktop.png'),
      fullPage: true,
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({
      path: testInfo.outputPath('circle-welcome-mobile.png'),
      fullPage: true,
    })

    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(
      audit.violations.filter((item) => ['critical', 'serious'].includes(item.impact ?? '')),
    ).toEqual([])
  } finally {
    if (postId !== undefined) await bestEffortWrite(page.request, 'delete', '/api/posts/' + postId)
    if (circleId !== undefined)
      await bestEffortWrite(page.request, 'post', '/api/circles/' + circleId + '/archive')
  }
})
