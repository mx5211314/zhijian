import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

const historyEntries: unknown[] = JSON.parse(
  readFileSync(new URL('../../docs/announcement-history.json', import.meta.url), 'utf8'),
)

async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function create(request: APIRequestContext, path: string, data: unknown) {
  const response = await write(request, 'post', path, data)
  await expect(response).toBeOK()
  const body = await response.text()
  return body ? JSON.parse(body) : undefined
}
const titles: string[] = []
const postIds: number[] = []
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5174')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await create(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
  titles.length = 0
  postIds.length = 0
})
test.afterEach(async ({ page }) => {
  // 只撤回本用例明确创建的公告，避免后续整站测试出现额外未读。
  const who = await page.request.get('/api/auth/me')
  if (!who.ok()) return
  for (const id of postIds) await write(page.request, 'delete', '/api/posts/' + id)
  const response = await page.request.get('/api/admin/announcements')
  if (!response.ok()) return
  const entries = (await response.json()).items
  for (const item of entries.filter((item: { title: string }) => titles.includes(item.title))) {
    if (item.status === 'PUBLISHED')
      await write(page.request, 'post', '/api/admin/announcements/' + item.id + '/withdraw', {
        revision: item.revision,
      })
    else if (item.status === 'DRAFT')
      await write(
        page.request,
        'delete',
        '/api/admin/announcements/' + item.id + '?revision=' + item.revision,
      )
  }
})

test('手机粗指针卡片资料不被按钮挤竖排，长圈子名与我的人像入口', async ({ browser }, testInfo) => {
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:5174',
    viewport: { width: 360, height: 780 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1.5,
  })
  try {
    await create(context.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
    const group = await create(context.request, '/api/circles', {
      name: '周末出逃计划和我们的很长圈子名字',
      description: '',
      coverKey: 'forest',
    })
    const record = await create(context.request, '/api/posts', {
      kind: 'MEMORY',
      visibility: 'CIRCLE',
      circleId: group.id,
      title: '手机标题正常显示',
      body: '昵称、圈子和时间不能挤成一字一行。',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    })
    postIds.push(record.id)
    const friend = await context.newPage()
    await friend.goto('/')
    const card = friend.locator('[data-post-id="' + record.id + '"]')
    await expect(card).toBeVisible()
    expect(await friend.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
    for (const width of [360, 320, 390, 430, 1440]) {
      await friend.setViewportSize({ width, height: 780 })
      expect(await friend.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      expect(
        await card
          .locator('.post-identity')
          .evaluate((element) => element.getBoundingClientRect().width),
      ).toBeGreaterThan(175)
      expect(
        await card
          .locator('.post-circle-context')
          .evaluate((element) => element.getBoundingClientRect().height),
      ).toBeLessThan(60)
      if (width <= 430) {
        const link = card.getByRole('link', { name: group.name + '，圈内成员可见', exact: true })
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect(await link.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
      }
      expect(
        await card
          .locator('.post-meta')
          .evaluate((element) => element.getBoundingClientRect().height),
      ).toBeLessThan(60)
      const regions = await card.evaluate(element => {
        const identity = element.querySelector('.post-identity')!.getBoundingClientRect()
        const controls = element.querySelector('.post-card-controls')!.getBoundingClientRect()
        return { identityRight: identity.right, identityBottom: identity.bottom, controlsLeft: controls.left, controlsTop: controls.top }
      })
      expect(regions.identityRight <= regions.controlsLeft + 1 || regions.identityBottom <= regions.controlsTop + 1).toBe(true)
      await expect(card.locator('.memory-tag')).toHaveCSS('white-space', 'nowrap')
    }
    await friend.setViewportSize({ width: 390, height: 844 })
    await card.screenshot({ path: testInfo.outputPath('post-card-touch-fixed.png') })
    const mine = friend
      .getByRole('navigation', { name: '移动导航' })
      .getByRole('link', { name: '我的', exact: true })
    await expect(mine.locator('svg')).toHaveClass(/user-round/)
    await mine.click()
    await expect(friend.locator('.profile-home-card h1')).toBeVisible()
    await expect(friend.getByRole('group', { name: '个人记录类型' })).toBeVisible()
    await expect(friend.getByRole('button', { name: '设置', exact: true })).toBeVisible()
    expect(
      (await new AxeBuilder({ page: friend }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
    ).toEqual([])
    await friend.screenshot({ path: testInfo.outputPath('profile-home-touch.png') })
  } finally {
    await context.close()
  }
})

test('发布图片按钮与正文有独立间距，预览和窄屏触摸目标正常', async ({ page }, testInfo) => {
  let releaseSave!: () => void
  let saveStarted!: () => void
  const saveGate = new Promise<void>((resolve) => {
    releaseSave = resolve
  })
  const saving = new Promise<void>((resolve) => {
    saveStarted = resolve
  })
  await page.route('**/api/drafts', async (route) => {
    if (route.request().method() === 'POST') {
      saveStarted()
      await saveGate
    }
    await route.continue()
  })
  try {
    const originalDrafts = new Set<number>(
      (await (await page.request.get('/api/drafts')).json()).map((item: { id: number }) => item.id),
    )
    await page.goto('/profile')
    await page.locator('.main-column').getByRole('button', { name: '记一件小事', exact: true }).click()
    const modal = page.getByRole('dialog', { name: '记一件小事' })
    await modal
      .getByLabel('今天有什么想留住的？', { exact: true })
      .fill('上传工具放在正文之外，不能覆盖输入和焦点边框。')
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 740 })
      const top = await modal
        .locator('.composer-entry-points')
        .evaluate((element) => element.getBoundingClientRect().top)
      const bottom = await modal
        .locator('textarea')
        .first()
        .evaluate((element) => element.getBoundingClientRect().bottom)
      expect(top - bottom).toBeGreaterThanOrEqual(14)
      expect(
        await modal
          .locator('.composer-upload-button')
          .evaluate((element) => element.getBoundingClientRect().height),
      ).toBeGreaterThanOrEqual(44)
      expect(await modal.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      )
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await modal.screenshot({ path: testInfo.outputPath('composer-image-spacing.png') })
    await saving
    // 编辑器使用独立内容区滚动，固定的标题和发布操作始终保留。
    await page.setViewportSize({ width: 390, height: 480 })
    const content = modal.getByRole('region', { name: '记录编辑区', exact: true })
    await expect
      .poll(() => content.evaluate((element) => element.scrollHeight - element.clientHeight))
      .toBeGreaterThan(30)
    await expect(modal).toHaveAttribute('aria-busy', 'true')
    await content.focus()
    await expect(content).toBeFocused()
    await content.evaluate((element) => {
      element.scrollTop = 0
    })
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => content.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
    expect(
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
    ).toEqual([])
    releaseSave()
    await expect(modal).toHaveAttribute('aria-busy', 'false')
    await modal.getByRole('button', { name: '关闭', exact: true }).click()
    await expect(modal).not.toBeVisible()
    // 截图期间会自动保存草稿，只清理本用例新建的记录，保留其他用例的数据。
    const drafts = await (await page.request.get('/api/drafts')).json()
    for (const draft of drafts) {
      if (
        !originalDrafts.has(draft.id) &&
        draft.body === '上传工具放在正文之外，不能覆盖输入和焦点边框。'
      )
        await expect(
          await write(
            page.request,
            'delete',
            '/api/drafts/' + draft.id + '?revision=' + draft.revision,
          ),
        ).toBeOK()
    }
  } finally {
    // 断言失败时同样释放请求，避免页面关闭阶段等待悬挂路由。
    releaseSave()
    await page.unrouteAll({ behavior: 'wait' })
  }
})

test('管理端草稿、预览、发布、铃铛分类与已读，普通账号不能管理', async ({
  page,
  browser,
}, testInfo) => {
  const title = '管理端验收 ' + randomUUID().slice(0, 6)
  titles.push(title)
  await page.goto('/profile')
  await page.locator('.sidebar-nav-group').filter({ has: page.locator('a[href="/admin"]') }).locator('summary').click()
  await expect(
    page
      .getByRole('navigation', { name: '主导航', exact: true })
      .getByRole('link', { name: '站点管理', exact: true }),
  ).toBeVisible()
  await page
    .locator('.profile-header-actions')
    .getByRole('link', { name: '站点管理', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: '站点管理', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: '后台运行概览' })).toBeVisible()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    await expect(page.getByRole('heading', { name: '运行概览', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/profile')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page
    .getByRole('dialog', { name: '空间设置' })
    .getByRole('link', { name: /站点管理/ })
    .click()
  await expect(page.getByRole('heading', { name: '站点管理', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '新建公告', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '写一条公告' })
  await editor.getByLabel('公告标题', { exact: true }).fill(title)
  await editor.getByLabel('一句话摘要', { exact: true }).fill('新增管理与公告中心。')
  await editor
    .getByLabel('公告正文', { exact: true })
    .fill(
      '第一项：新功能清楚发布。\n第二项：重要消息与朋友回应分开。\n<script>不能作为 HTML 运行</script>',
    )
  await editor.getByRole('button', { name: /^功能/ }).click()
  const today = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
  await editor.locator('[data-date="' + today + '"]').click()
  await editor.getByRole('button', { name: '预览效果', exact: true }).click()
  await expect(editor.locator('.announcement-preview-paper')).toContainText('<script>')
  await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
  await expect(editor).not.toBeVisible()
  const row = page.locator('.admin-announcement-row').filter({ hasText: title })
  await expect(row).toContainText('草稿')
  await row.getByRole('button', { name: '发布', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '发布这条公告？' })
    .getByRole('button', { name: '确认发布', exact: true })
    .click()
  await expect(row).toContainText('已发布')
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  const preview = page.getByRole('region', { name: '通知预览' })
  await expect(preview).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/admin')
  await preview.getByRole('button', { name: '系统公告', exact: true }).click()
  await preview.getByRole('button', { name: new RegExp(title) }).click()
  const detail = page.getByRole('dialog', { name: '站点公告', exact: true })
  await expect(detail.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await expect(detail).toContainText('<script>不能作为 HTML 运行</script>')
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(page.locator('.announcement-entry').filter({ hasText: title })).toContainText('已读')
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:5174' })
  try {
    await create(other.request, '/api/auth/login', {
      username: 'xiaolin',
      password: 'Between2026!',
    })
    expect((await other.request.get('/api/admin/announcements')).status()).toBe(403)
    expect((await other.request.get('/api/admin/mail')).status()).toBe(403)
    const friend = await other.newPage()
    await friend.goto('/admin')
    await expect(friend).toHaveURL(/\/profile/)
    await expect(friend.getByRole('link', { name: /站点管理/ })).toHaveCount(0)
  } finally {
    await other.close()
  }
  await page.goto('/admin')
  await expect(page.locator('.admin-announcement-row').filter({ hasText: title })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page
    .locator('.admin-view')
    .screenshot({ path: testInfo.outputPath('admin-announcements-mobile.png') })
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
})

test('历史补录按日期从早到晚，来源幂等，邮件缺凭据不假启用', async ({ page }, testInfo) => {
  await page.goto('/admin')
  const history = page.locator('.admin-history-import')
  await expect(history).toContainText(/已存在 \d+ 条，待补录 \d+ 条/)
  const importButton = history.getByRole('button', { name: '补录历史更新', exact: true })
  if (await importButton.isVisible()) {
    await importButton.click()
    await page.getByRole('alertdialog', { name: '发布历史更新公告？' })
      .getByRole('button', { name: '发布历史更新', exact: true }).click()
  } else {
    await history.getByRole('button', { name: '重新核对', exact: true }).click()
  }
  await expect(
    page.locator('.admin-announcement-row').filter({ hasText: '记录有了自己的家' }),
  ).toBeVisible()
  const first = await (await page.request.get('/api/announcements?order=oldest')).json()
  expect(first.items.filter((item: { historical: boolean }) => item.historical)).toHaveLength(
    historyEntries.length,
  )
  const dates = first.items.map((item: { occurredOn: string }) => item.occurredOn)
  expect(dates).toEqual([...dates].sort())
  await expect(page.locator('.admin-history-import')).toContainText('历史更新已补齐')
  await expect(page.locator('.admin-history-import')).toContainText(
    `已存在 ${historyEntries.length} 条，待补录 0 条`,
  )
  await page.getByRole('button', { name: '重新核对', exact: true }).click()
  await expect(page.getByRole('alertdialog', { name: '发布历史更新公告？' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '重新核对', exact: true })).toBeEnabled()
  expect(
    (await (await page.request.get('/api/announcements?order=oldest')).json()).items,
  ).toHaveLength(first.items.length)
  await page.goto('/notifications')
  await page
    .getByRole('group', { name: '公告排序', exact: true })
    .getByRole('button', { name: '从最早开始', exact: true })
    .click()
  const days = page.locator('[data-announcement-date]')
  await expect(days.first()).toHaveAttribute('data-announcement-date', '2026-11-20')
  const timelineDates = await days.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('data-announcement-date')),
  )
  expect(timelineDates).toEqual([...new Set(timelineDates)].sort())
  await expect(days.first().getByRole('time')).toHaveCount(1)
  await page.screenshot({ path: testInfo.outputPath('announcement-timeline-desktop.png') })
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.screenshot({ path: testInfo.outputPath('announcement-timeline-mobile.png') })
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
  await days
    .first()
    .getByRole('button', { name: /^记录有了自己的家/ })
    .click()
  const historyDetail = page.getByRole('dialog', { name: '站点公告', exact: true })
  await expect(historyDetail).toContainText('历史更新补录')
  await historyDetail.getByRole('button', { name: '关闭', exact: true }).click()
  await page
    .getByRole('group', { name: '公告排序', exact: true })
    .getByRole('button', { name: '最新在前', exact: true })
    .click()
  await expect(days.first()).toHaveAttribute('data-announcement-date', dates.at(-1))
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/admin?section=mail')
  await expect(page.getByRole('heading', { name: '邮箱找回密码', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '授权码只在本机填写', exact: true })).toBeVisible()
  expect(
    (
      await write(page.request, 'put', '/api/admin/mail', {
        enabled: true,
        host: 'smtp.example.test',
        port: 465,
        username: 'sender@example.test',
        password: 'not-real',
        from: 'sender@example.test',
        security: 'TLS',
        currentPassword: 'Between2026!',
      })
    ).status(),
  ).toBe(403)
})

test('短暂 502 读取重试且模块独立，写入只发一次', async ({ page }) => {
  let failures = 0
  await page.route('**/api/circles/page**', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    failures++
    if (failures <= 2)
      await route.fulfill({ status: 502, contentType: 'text/html', body: 'Bad Gateway' })
    else await route.continue()
  })
  await page.goto('/circles')
  await expect(
    page.getByRole('heading', { name: '我的圈子', exact: true }),
  ).toBeVisible()
  await expect(page.locator('.circle-card').first()).toBeVisible()
  expect(failures).toBeGreaterThanOrEqual(3)
  await page.route('**/api/notifications/groups/page**', (route) =>
    route.fulfill({ status: 502, contentType: 'text/html', body: 'Bad Gateway' }),
  )
  await page.goto('/')
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  const preview = page.getByRole('region', { name: '通知预览' })
  await preview.getByRole('button', { name: '朋友互动', exact: true }).click()
  await expect(preview.getByRole('alert')).toContainText('连接暂时不稳定')
  await expect(page.locator('.sidebar-circle').first()).toBeVisible()
  await expect(page.getByText('圈子与消息暂时未能刷新', { exact: false })).toHaveCount(0)
  await page.keyboard.press('Escape')
  let writes = 0
  await page.route(
    (url) =>
      url.pathname === '/api/posts' ||
      (url.pathname.startsWith('/api/drafts/') && url.pathname.endsWith('/publish')),
    async (route) => {
      if (route.request().method() === 'POST') {
        writes++
        await route.fulfill({ status: 502, contentType: 'text/html', body: 'Bad Gateway' })
      } else await route.continue()
    },
  )
  await page.getByRole('button', { name: '记一件小事', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: '记一件小事' })
  await dialog.locator('.composer-options > summary').click()
  await dialog.getByLabel('标题（可以不写）', { exact: true }).fill('不重试发布')
  await dialog.getByLabel('今天有什么想留住的？', { exact: true }).fill('写操作只提交一次。')
  await dialog.getByRole('button', { name: '发布', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('连接暂时不稳定')
  expect(writes).toBe(1)
})

test('退出登录先卸载私密记录，断网失败也不恢复旧页，成功后无需下载登录模块', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-post-id]').first()).toBeVisible()
  await page.route(
    '**/api/auth/logout',
    async (route) => {
      await new Promise((done) => setTimeout(done, 1200))
      await route.fulfill({ status: 502, contentType: 'text/html', body: 'Bad Gateway' })
    },
    { times: 1 },
  )
  await page.goto('/profile')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page
    .getByRole('dialog', { name: '空间设置' })
    .getByRole('button', { name: '退出登录', exact: true })
    .click()
  await expect(page.locator('[data-post-id]')).toHaveCount(0)
  await expect(page.locator('.app-shell')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '退出请求还没确认', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '重试退出', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.locator('[data-post-id]')).toHaveCount(0)
  expect((await page.request.get('/api/auth/me')).status()).toBe(401)
})
