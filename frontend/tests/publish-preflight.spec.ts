import { test, expect, type Page, type Locator } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function login(page: Page) {
  const config = await (await page.request.get('/api/auth/config')).json()
  expect(config.demo).toBe(true)
  await expect
    .poll(
      async () => {
        const csrf = await (await page.request.get('/api/auth/csrf')).json()
        return (
          await page.request.post('/api/auth/login', {
            data: { username: config.username, password: config.password },
            headers: { [csrf.headerName]: csrf.token },
          })
        ).status()
      },
      { intervals: [1000, 2000], timeout: 20000 },
    )
    .toBe(200)
}
async function editor(page: Page) {
  await page.goto('/')
  const button = page.getByRole('button', { name: '记一件小事', exact: true })
  if (await button.isVisible()) await button.click()
  else await page.getByRole('button', { name: '写下今天的故事', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '记一件小事', exact: true })
  await expect(modal.getByRole('textbox', { name: '今天有什么想留住的？' })).toBeEnabled()
  return modal
}
async function review(modal: Locator) {
  await modal.getByRole('button', { name: '发布记录', exact: true }).click()
  const region = modal.getByRole('region', { name: '发布前检查', exact: true })
  await expect(region).toBeVisible()
  await expect(region.getByText('正在检查照片和未完成草稿…')).toHaveCount(0)
  return region
}
async function confirm(modal: Locator, region: Locator) {
  for (const box of await region.getByRole('checkbox').all()) await box.check()
  await modal.getByRole('button', { name: '确认发布', exact: true }).click()
}
test.beforeEach(async ({ page }) => login(page))

test('冷启动圈子列表迟到不取消私密发布检查', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  let releaseCircles!: () => void
  let markStarted!: () => void
  const gate = new Promise<void>((resolve) => { releaseCircles = resolve })
  const started = new Promise<void>((resolve) => { markStarted = resolve })
  await page.route('**/api/circles/page*', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    markStarted()
    await gate
    await route.continue()
  })
  try {
    const modal = await editor(page)
    await started
    await modal.getByRole('textbox', { name: '今天有什么想留住的？' }).fill('首页刚打开就写的私密内容')
    const region = await review(modal)
    const withoutTitle = region.getByLabel('标题还没有填写，确认不填写标题。')
    await expect(withoutTitle).toBeVisible()
    for (const box of await region.getByRole('checkbox').all()) await box.check()
    const circlesLoaded = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/circles/page' && response.request().method() === 'GET')
    releaseCircles()
    await circlesLoaded
    await expect.poll(() => modal.getByLabel('留在哪里').locator('option').count()).toBeGreaterThan(1)
    await expect(withoutTitle).toBeChecked()
    await expect(region.getByText('内容或范围已变化，请重新检查。')).toHaveCount(0)
    await expect(modal.getByRole('button', { name: '确认发布', exact: true })).toBeEnabled()
  } finally {
    releaseCircles()
  }
})

test('手机私密发布检查空标题和未完成草稿，勾选后才能提交', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  await expect(
    await page.request.post('/api/drafts', {
      headers: { [csrf.headerName]: csrf.token },
      data: {
        kind: 'NOTE',
        visibility: 'SELF',
        title: '另一份未完成内容',
        body: '稍后继续',
        timeLabel: '',
        location: '',
        linkUrl: '',
        mediaIds: [],
        revision: 0,
      },
    }),
  ).toBeOK()
  const modal = await editor(page)
  await expect(modal.getByLabel('留在哪里')).toHaveValue('self')
  const body = '私密检查-' + randomUUID()
  await modal.getByRole('textbox', { name: '今天有什么想留住的？' }).fill(body)
  const region = await review(modal)
  await expect(region).toContainText('仅自己可见')
  await expect(region.getByLabel('标题还没有填写，确认不填写标题。')).toBeVisible()
  await expect(region).toContainText('其他未完成草稿')
  await expect(modal.getByRole('button', { name: '确认发布', exact: true })).toBeDisabled()
  await page.screenshot({ path: '../runtime/publish-preflight-browser/private-review.png' })
  await confirm(modal, region)
  await expect(modal).not.toBeVisible()
  const posts = await (
    await page.request.get('/api/posts?scope=mine&search=' + encodeURIComponent(body))
  ).json()
  const post = posts.items.find((item: { body: string }) => item.body === body)
  expect(post.visibility).toBe('SELF')
  expect(post.title).toBe('')
})

test('共同记录缺标题和空白正文时集中显示原因', async ({ page }) => {
  const modal = await editor(page)
  await modal.getByRole('button', { name: '共同记录', exact: true }).click()
  const region = await review(modal)
  await expect(region).toContainText('共同记录需要标题')
  await expect(region).toContainText('正文还没有填写')
  await expect(modal.getByRole('button', { name: '确认发布', exact: true })).toBeDisabled()
})

test('圈内发布展示圈名，改为私密会使旧检查失效', async ({ page }) => {
  const circles = await (await page.request.get('/api/circles')).json()
  const circle = circles.find((item: { status: string }) => item.status === 'ACTIVE')
  expect(circle).toBeTruthy()
  const modal = await editor(page)
  await modal.getByLabel('留在哪里').selectOption(String(circle.id))
  const title = '范围检查-' + randomUUID().slice(0, 8)
  await modal.getByRole('textbox', { name: '标题（可以不写）' }).fill(title)
  await modal.getByRole('textbox', { name: '今天有什么想留住的？' }).fill('原本想只留给自己。')
  const region = await review(modal)
  await expect(region).toContainText(circle.name)
  await expect(modal.getByRole('button', { name: '确认发布', exact: true })).toBeDisabled()
  await region.getByRole('button', { name: '改为仅自己可见', exact: true }).click()
  await expect(region).toContainText('内容或范围已变化')
  await region.getByRole('button', { name: '重新检查', exact: true }).click()
  await expect(region).toContainText('仅自己可见')
  await expect(region.getByText('正在检查照片和未完成草稿…')).toHaveCount(0)
  await confirm(modal, region)
  await expect(modal).not.toBeVisible()
  const posts = await (
    await page.request.get('/api/posts?scope=mine&search=' + encodeURIComponent(title))
  ).json()
  expect(posts.items.find((item: { title: string }) => item.title === title).visibility).toBe(
    'SELF',
  )
})

test('超大原图被拒绝，清单查询失败允许重试且不假装检查成功', async ({ page }) => {
  const modal = await editor(page)
  await modal.getByLabel('从相册选择照片', { exact: true }).setInputFiles({
    name: '超大照片.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(32 * 1024 * 1024 + 1),
  })
  await expect(modal.getByRole('alert').filter({ hasText: '超大照片.png' })).toContainText('32 MB')
  await expect(modal.locator('[data-organizer-photo]')).toHaveCount(0)
  await modal.getByRole('textbox', { name: '标题（可以不写）' }).fill('检查失败后重试')
  await modal.getByRole('textbox', { name: '今天有什么想留住的？' }).fill('正文')
  await page.route('**/api/drafts', async (route) => {
    if (route.request().method() === 'GET')
      await route.fulfill({ status: 503, json: { message: '检查服务暂不可用' } })
    else await route.continue()
  })
  const region = await review(modal)
  await expect(region).toContainText('发布前检查未完成')
  await expect(region).not.toContainText('没有其他未完成草稿')
  await page.unroute('**/api/drafts')
  await region.getByRole('button', { name: '重新检查', exact: true }).click()
  await expect(region.getByRole('alert')).toHaveCount(0)
  await expect(region).toContainText('检查通过')
})

test('草稿列表的发布先打开最新草稿，再统一检查', async ({ page }) => {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const title = '草稿检查-' + randomUUID().slice(0, 8)
  const saved = await page.request.post('/api/drafts', {
    headers: { [csrf.headerName]: csrf.token },
    data: {
      kind: 'NOTE',
      visibility: 'SELF',
      title,
      body: '尚未完成的草稿',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
      revision: 0,
    },
  })
  await expect(saved).toBeOK()
  const draft = await saved.json()
  await page.goto('/drafts')
  await page
    .locator(`[data-draft-id="${draft.id}"]`)
    .getByRole('button', { name: '发布', exact: true })
    .click()
  const modal = page.getByRole('dialog', { name: '继续写草稿', exact: true })
  await expect(modal.getByRole('textbox', { name: '标题（可以不写）' })).toHaveValue(title)
  const region = await review(modal)
  await confirm(modal, region)
  await expect(modal).not.toBeVisible()
})
