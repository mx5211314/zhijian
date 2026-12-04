import { selectOption } from './helpers/select-option'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

async function write(request: APIRequestContext, path: string, data: unknown, method = 'POST') {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.fetch(path, {
    method,
    headers: { [csrf.headerName]: csrf.token },
    data,
  })
  expect(response.ok(), await response.text()).toBe(true)
  return response.headers()['content-type']?.includes('json') ? response.json() : undefined
}
async function choose(page: Page, label: string, name: string) {
  const control = page.getByRole('combobox', { name: label, exact: true })
  if (await control.evaluate((element) => element.tagName === 'SELECT')) {
    await selectOption(control, { label: name })
    return
  }
  await control.click()
  await page.getByRole('option', { name, exact: true }).click()
}
test.beforeEach(async ({ page }) => {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
})

test('月度回顾真实生成、编排确认、圈友审核、手机布局与数据下载', async ({
  page,
  playwright,
  browser,
}, info) => {
  const circle = await write(page.request, '/api/circles', {
    name: '回忆导出验收 ' + Date.now(),
    description: '',
    coverKey: 'forest',
  })
  const invitation = await write(page.request, `/api/circles/${circle.id}/invites`, {})
  const title = '我们的八月旅行 ' + circle.id
  const friend = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL })
  try {
    await write(friend, '/api/auth/login', {
      username: 'xiaolin',
      password: 'Between2026!',
    })
    // 走真实入圈审批，不给浏览器测试绕过成员规则。
    await write(friend, `/api/invitations/${invitation.token}/accept`, {
      message: '一起整理旅行记录',
    })
    const requests = await (
      await page.request.get(`/api/circles/${circle.id}/join-requests?status=PENDING`)
    ).json()
    await write(
      page.request,
      `/api/circles/${circle.id}/join-requests/${requests.items[0].id}/decision`,
      { decision: 'APPROVE', note: '欢迎补充' },
    )
    const createRecord = (request: APIRequestContext, title: string) =>
      write(request, '/api/posts', {
        kind: 'MEMORY',
        visibility: 'CIRCLE',
        circleId: circle.id,
        title,
        body: title + '，这是保存过的真实记录。',
        occurredOn: '2024-08-06',
        timeLabel: '',
        location: '',
        linkUrl: '',
        mediaIds: [],
      })
    const ownerRecord = await createRecord(page.request, '八月的海边散步')
    const friendRecord = await createRecord(friend, '圈友记得的晚餐')
    await page.goto('/profile')
    await page.locator('.profile-shortcuts-details > summary').click()
    await page.getByRole('link', { name: /回顾与回忆册/ }).click()
    await page.getByRole('button', { name: '新建回忆册', exact: true }).click()
    await choose(page, '来源圈子', circle.name)
    await page.getByLabel('回顾月份', { exact: true }).fill('2024-08')
    await page.getByRole('button', { name: '创建仅自己可见的草稿' }).click()
    await expect(page.getByLabel('回忆册标题', { exact: true })).toBeVisible()
    await expect(page.getByLabel('回忆文字', { exact: true })).toHaveValue(
      '八月的海边散步，这是保存过的真实记录。',
    )
    const shared = page.getByRole('button', { name: '确认并分享给圈友' })
    await expect(shared).toBeDisabled()
    await page.getByLabel('回忆册标题', { exact: true }).fill(title)
    await page.getByLabel('章节', { exact: true }).fill('第一章 · 看海')
    await page.getByRole('button', { name: '预览排版' }).click()
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
    await page.getByRole('checkbox', { name: '我已核对文字、照片和顺序，确认保存当前内容' }).check()
    await shared.click()
    await expect(page.locator('.memory-workspace').getByRole('status')).toContainText(
      '已分享给这个圈子',
    )
    await page.setViewportSize({ width: 390, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath('memory-book-mobile.png'), fullPage: true })
    await selectOption(page
      .getByRole('combobox', { name: '选择圈友', exact: true }), String(friendRecord.author.id))
    await page.getByRole('button', { name: '邀请补充', exact: true }).click()
    await expect(page.locator('.memory-workspace').getByRole('status')).toContainText('邀请已放入')
    const list = await (await friend.get('/api/memory-books')).json()
    const book = list.find((item: { title: string }) => item.title === title)
    expect(book).toBeDefined()
    expect(book.circleId).toBe(circle.id)
    expect((await friend.get(`/api/posts/${friendRecord.id}`)).status()).toBe(200)
    expect((await page.request.get(`/api/posts/${friendRecord.id}`)).status()).toBe(200)
    expect((await friend.get(`/api/memory-books/${book.id}`)).status()).toBe(200)
    await write(friend, `/api/memory-books/${book.id}/submissions`, {
      postId: friendRecord.id,
      sourceRevision: friendRecord.revision,
    })
    await page.getByRole('button', { name: '返回书架' }).click()
    await page.getByRole('button').filter({ hasText: title }).click()
    await page.getByRole('button', { name: '确认收录', exact: true }).click()
    await expect(page.locator('.memory-workspace').getByRole('status')).toContainText(
      '已收录到草稿',
    )
    await expect(page.getByLabel('回忆文字', { exact: true })).toHaveCount(2)
    await page.getByRole('link', { name: '个人数据导出', exact: true }).click()
    await choose(page, '导出圈子', circle.name)
    await page
      .getByRole('checkbox', { name: '我已确认导出范围，并会妥善保管下载的个人数据' })
      .check()
    const downloading = page.waitForEvent('download')
    await page.getByRole('button', { name: '确认并下载 ZIP' }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toMatch(/^between-personal-data-.*[.]zip$/)
    expect(await download.failure()).toBeNull()
    await expect(page.locator('.memory-workspace').getByRole('status')).toContainText(
      '导出包已生成',
    )
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath('personal-export-mobile.png'), fullPage: true })
    // 以真实接口创建超过一页的本人补充，核对分页、修订失效和删除后撤回。
    let authorizedId = 0
    for (let index = 0; index < 31; index++) {
      const body = '授权审查补充' + String(index).padStart(2, '0')
      const result = await write(friend, `/api/posts/${ownerRecord.id}/contributions`, {
        body,
        mediaIds: [],
      })
      if (index === 0)
        authorizedId = result.contributions.find(
          (entry: { body: string }) => entry.body === body,
        ).id
    }
    const context = await browser.newContext({
      storageState: await friend.storageState(),
      baseURL: test.info().project.use.baseURL,
      viewport: { width: 390, height: 844 },
    })
    try {
      const friendPage = await context.newPage()
      await friendPage.goto('/data-export')
      await expect(friendPage.locator('.memory-consent')).toHaveCount(30)
      await friendPage.getByRole('button', { name: '加载更多授权', exact: true }).click()
      const target = friendPage.locator('.memory-consent').filter({ hasText: '授权审查补充00' })
      await expect(target).toBeVisible()
      await target.getByRole('button', { name: '授权主记录作者导出此补充', exact: true }).click()
      await expect(friendPage.locator('.memory-workspace').getByRole('status')).toContainText(
        '已单独授权',
      )
      await write(
        friend,
        `/api/posts/${ownerRecord.id}/contributions/${authorizedId}`,
        { revision: 0, body: '修订后的授权审查补充', mediaIds: [] },
        'PATCH',
      )
      await friendPage.reload()
      await friendPage.getByRole('button', { name: '加载更多授权', exact: true }).click()
      const revised = friendPage
        .locator('.memory-consent')
        .filter({ hasText: '修订后的授权审查补充' })
      await expect(revised).toContainText('旧授权已失效')
      await expect(revised.getByRole('button', { name: '撤回导出授权', exact: true })).toBeVisible()
      await write(
        friend,
        `/api/posts/${ownerRecord.id}/contributions/${authorizedId}`,
        undefined,
        'DELETE',
      )
      await friendPage.reload()
      await friendPage.getByRole('button', { name: '加载更多授权', exact: true }).click()
      const unavailable = friendPage
        .locator('.memory-consent')
        .filter({ hasText: '来源已删除或当前无权读取' })
      await expect(unavailable).toHaveCount(1)
      await expect(friendPage.getByText('修订后的授权审查补充', { exact: true })).toHaveCount(0)
      await expect(
        unavailable.getByRole('button', { name: '授权主记录作者导出此补充' }),
      ).toHaveCount(0)
      await unavailable.scrollIntoViewIfNeeded()
      await friendPage.screenshot({ path: info.outputPath('personal-export-withdraw-mobile.png') })
      await unavailable.getByRole('button', { name: '撤回导出授权', exact: true }).click()
      await expect(friendPage.locator('.memory-workspace').getByRole('status')).toContainText(
        '已撤回',
      )
      await expect(
        friendPage.getByText('来源已删除或当前无权读取，可撤回旧授权。', { exact: true }),
      ).toHaveCount(0)
      expect(
        await friendPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBe(true)
    } finally {
      await context.close()
    }
  } finally {
    await friend.dispose()
  }
})

test('年度和专题可选、空范围不编造草稿、导出必须本人确认', async ({ page }) => {
  await page.goto('/memory-books')
  await page.getByRole('button', { name: '新建回忆册', exact: true }).click()
  await choose(page, '回忆册类型', '年度回顾')
  await page.getByLabel('回顾年份', { exact: true }).fill('1901')
  await page.getByRole('button', { name: '创建仅自己可见的草稿' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('这个范围还没有本人记录')
  await choose(page, '回忆册类型', '专题回忆册')
  await page.getByRole('checkbox', { name: '按真实记录和照片生成草稿' }).uncheck()
  await page.getByLabel('标题（可选）', { exact: true }).fill('待整理的旅行')
  await page.getByRole('button', { name: '创建仅自己可见的草稿' }).click()
  await expect(page.getByLabel('回忆册标题', { exact: true })).toHaveValue('待整理的旅行')
  await page.goto('/data-export')
  await expect(page.getByRole('button', { name: '确认并下载 ZIP' })).toBeDisabled()
  await page.getByRole('checkbox', { name: '我已确认导出范围，并会妥善保管下载的个人数据' }).check()
  await page.getByRole('checkbox', { name: '全部时间', exact: true }).uncheck()
  await expect(page.getByRole('button', { name: '确认并下载 ZIP' })).toBeDisabled()
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 850 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
