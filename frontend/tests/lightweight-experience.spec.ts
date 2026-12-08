import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { selectOption } from './helpers/select-option'

async function write(page: Page, path: string, data: unknown, method: 'POST' | 'PUT' = 'POST') {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const response = await page.request.fetch('/api' + path, {
    method,
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  return response.json()
}
async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  ).toBe(true)
}
test.beforeEach(async ({ page }) => {
  const config = await (await page.request.get('/api/auth/config')).json()
  expect(config.demo).toBe(true)
  await write(page, '/auth/login', { username: config.username, password: config.password })
})

test('四档宽度正文优先、个人记录提前、圈子工具分组且操作区无溢出', async ({ page }, info) => {
  const circle = await write(page, '/circles', {
    name: '减负布局-' + randomUUID().slice(0, 8),
    description: '',
    coverKey: 'coast',
  })
  const metrics = []
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await ready(page, '/profile')
    await expect(page.locator('.profile-primary-shortcuts')).toContainText('我的收藏')
    await expect(page.locator('.profile-primary-shortcuts')).toContainText('我的草稿')
    const first = page
      .getByRole('region', { name: '个人记录列表', exact: true })
      .locator('.post-card')
      .first()
    await expect(first).toBeVisible()
    if (width < 768) expect((await first.boundingBox())!.y).toBeLessThan(880)
    await noOverflow(page)
    metrics.push({
      width,
      firstPost: await first.boundingBox(),
      cover: await page.locator('.personal-profile-cover').boundingBox(),
    })
    if (width === 390) await page.screenshot({ path: info.outputPath('profile-390.png') })
    await ready(page, '/circles/' + circle.id)
    await expect(page.getByRole('group', { name: '圈子主要内容' }).getByRole('button')).toHaveText([
      '日常',
      '活动',
      '照片',
    ])
    await page.locator('.circle-tools-menu > summary').click()
    await expect(page.locator('.circle-tool-groups > section')).toHaveCount(3)
    expect(await page.locator('.circle-tool-group-title').allTextContents()).toEqual([
      '回忆与陪伴',
      '一起办事',
      '资料与足迹',
    ])
    for (const button of await page.locator('.circle-tool-groups .circle-tool-entry').all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await noOverflow(page)
    await page
      .locator('.circle-home-heading')
      .getByRole('button', { name: '记一件小事', exact: true })
      .click()
    const modal = page.getByRole('dialog', { name: '记一件小事', exact: true })
    const body = modal.getByLabel('今天有什么想留住的？')
    await expect(body).toBeEnabled()
    await expect(modal.locator('.composer-options')).not.toHaveAttribute('open')
    await expect(modal.getByLabel('标题（可以不写）')).toBeHidden()
    await expect(modal.getByRole('button', { name: '发布', exact: true })).toBeInViewport()
    // 底部面板入场后再核对最终位置，避免读取动画中的临时位移。
    await expect.poll(async () => {
      const footer = (await modal.locator('.composer-actions').boundingBox())!
      return footer.y + footer.height
    }).toBeLessThanOrEqual(901)
    for (const button of await modal.locator('.composer-entry-points button').all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    if (width === 390) await page.screenshot({ path: info.outputPath('composer-390.png') })
    await noOverflow(page)
    await modal.getByRole('button', { name: '关闭', exact: true }).click()
    await expect(modal).not.toBeVisible()
  }
  await info.attach('四档布局尺寸', {
    body: JSON.stringify(metrics),
    contentType: 'application/json',
  })
})

test('圈内无标题记录一次发布，范围未变的正文修改一次保存', async ({ page }) => {
  const circle = await write(page, '/circles', {
    name: '一次发布-' + randomUUID().slice(0, 8),
    description: '',
    coverKey: 'coast',
  })
  await ready(page, '/circles/' + circle.id)
  await page
    .locator('.circle-home-heading')
    .getByRole('button', { name: '记一件小事', exact: true })
    .click()
  let modal = page.getByRole('dialog', { name: '记一件小事', exact: true })
  const text = '圈内一次记录-' + randomUUID()
  await modal.getByLabel('今天有什么想留住的？').fill(text)
  await modal.getByRole('button', { name: '发布', exact: true }).click()
  await expect(modal).not.toBeVisible()
  const posts = await (await page.request.get('/api/posts?circleId=' + circle.id)).json()
  const post = posts.items.find((item: { body: string }) => item.body === text)
  expect(post).toMatchObject({ title: '', visibility: 'CIRCLE', circleId: circle.id })
  await page.locator('[data-post-id="' + post.id + '"] .post-more-menu > summary').click()
  await page
    .locator('[data-post-id="' + post.id + '"]')
    .getByRole('button', { name: '编辑记录', exact: true })
    .click()
  modal = page.getByRole('dialog', { name: '编辑这件小事', exact: true })
  await modal.getByLabel('今天有什么想留住的？').fill(text + '，补记已经保存。')
  await modal.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(modal).not.toBeVisible()
  await page.reload()
  await expect(page.locator('[data-post-id="' + post.id + '"]')).toContainText('补记已经保存。')
})

test('已保存私密草稿扩大范围后显式确认，确认后仅发布一条', async ({ page }) => {
  const circle = await write(page, '/circles', {
    name: '范围确认-' + randomUUID().slice(0, 8),
    description: '',
    coverKey: 'coast',
  })
  const draft = await write(page, '/drafts', {
    kind: 'NOTE',
    visibility: 'SELF',
    title: '范围确认草稿-' + randomUUID().slice(0, 8),
    body: '原先只给自己看的内容',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
    revision: 0,
  })
  await ready(page, '/drafts')
  await page
    .locator('[data-draft-id="' + draft.id + '"]')
    .getByRole('button', { name: '继续写', exact: true })
    .click()
  const modal = page.getByRole('dialog', { name: '继续写草稿', exact: true })
  await selectOption(modal.getByLabel('发到哪里'), String(circle.id))
  await modal.getByRole('button', { name: '发布', exact: true }).click()
  const review = modal.getByRole('region', { name: '发布前检查', exact: true })
  await expect(review.getByRole('checkbox')).toBeVisible()
  await expect(modal.getByRole('button', { name: '确认发布', exact: true })).toBeDisabled()
  await review.getByRole('checkbox').check()
  await modal.getByRole('button', { name: '确认发布', exact: true }).click()
  await expect(modal).not.toBeVisible()
  const posts = await (await page.request.get('/api/posts?circleId=' + circle.id)).json()
  expect(posts.items.filter((item: { title: string }) => item.title === draft.title)).toHaveLength(
    1,
  )
})

test('收藏与共同回忆各自恢复关键词，首次进入栏目不串词', async ({ page }) => {
  await ready(page, '/saved')
  let search = page.getByRole('searchbox', { name: '搜索有权限查看的记录', exact: true })
  await search.fill('月亮')
  await search.press('Enter')
  await expect(search).toHaveValue('月亮')
  await page
    .locator('.mobile-nav a[href="/memories"], .sidebar a[href="/memories"]')
    .filter({ visible: true })
    .first()
    .click()
  await expect(page).toHaveURL(new RegExp('/memories$'))
  search = page.getByRole('searchbox', { name: '搜索有权限查看的记录', exact: true })
  await expect(search).toHaveValue('')
  await search.fill('海边')
  await search.press('Enter')
  await page.goBack()
  await expect(page).toHaveURL(new RegExp('/saved$'))
  await expect(
    page.getByRole('searchbox', { name: '搜索有权限查看的记录', exact: true }),
  ).toHaveValue('月亮')
  await page.goForward()
  await expect(
    page.getByRole('searchbox', { name: '搜索有权限查看的记录', exact: true }),
  ).toHaveValue('海边')
})

test('安全提醒收起不标为已读，新事件重新提示且正常退出仅显示进行中', async ({ page }) => {
  let count = 2,
    latest = 100,
    reads = 0
  await page.route('**/api/auth/security/summary', (route) =>
    route.fulfill({ json: { unreadCount: count, latestId: latest, alerts: [] } }),
  )
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/auth/security/events/read')) reads++
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page, '/profile')
  const notice = page.getByRole('complementary', { name: '账号安全提醒' })
  await expect(notice).toContainText('2 条账号安全提醒')
  await notice.getByRole('button', { name: '暂时收起安全提醒', exact: true }).click()
  await expect(notice).toBeHidden()
  expect(reads).toBe(0)
  count = 3
  latest++
  await page.evaluate(() => window.dispatchEvent(new Event('between:security-updated')))
  await expect(notice).toContainText('3 条账号安全提醒')
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/auth/logout', async (route) => {
    await gate
    await route.continue()
  })
  try {
    await page.locator('.profile-tools-compact > summary').click()
    await page
      .locator('.profile-tools-compact')
      .getByRole('button', { name: '退出登录', exact: true })
      .click()
    await expect(page.getByRole('heading', { name: '正在退出登录…', exact: true })).toBeVisible()
    await expect(
      page.getByText('正在安全退出，你的私密内容已经隐藏。', { exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: '正在退出…', exact: true })).toBeDisabled()
    expect(await page.getByText('网络恢复后可以重试退出。', { exact: false }).count()).toBe(0)
  } finally {
    release()
  }
  await expect(page).toHaveURL(new RegExp('/login$'))
})

test('空清单提供创建与添加首项动作，创建和刷新后可继续', async ({ page }) => {
  const circle = await write(page, '/circles', {
    name: '清单起步-' + randomUUID().slice(0, 8),
    description: '',
    coverKey: 'coast',
  })
  await ready(page, '/circles/' + circle.id + '?tab=checklists')
  await page
    .locator('.checklist-empty')
    .getByRole('button', { name: '创建清单', exact: true })
    .click()
  let modal = page.getByRole('dialog', { name: '新建共同清单', exact: true })
  const title = '一起散步-' + randomUUID().slice(0, 8)
  await modal.getByLabel('清单名称').fill(title)
  await modal.getByRole('button', { name: '创建清单', exact: true }).click()
  await expect(modal).not.toBeVisible()
  await page
    .locator('.checklist-empty')
    .getByRole('button', { name: '添加第一项', exact: true })
    .click()
  modal = page.getByRole('dialog', { name: '添加清单事项', exact: true })
  await modal.getByLabel('事项名称').fill('带一杯热茶')
  await modal.getByRole('button', { name: '添加事项', exact: true }).click()
  await expect(modal).not.toBeVisible()
  await expect(page.getByRole('region', { name: '圈子共同清单' })).toContainText('带一杯热茶')
  await page.reload()
  await page.locator('.checklist-card').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).click()
  await expect(page.getByRole('region', { name: '圈子共同清单' })).toContainText('带一杯热茶')
})
