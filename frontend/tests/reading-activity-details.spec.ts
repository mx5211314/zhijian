import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { openAccessibility } from './helpers/accessibility'

const widths = [320, 390, 430, 1440]

async function write(
  request: APIRequestContext,
  path: string,
  data?: unknown,
  method: 'post' | 'put' | 'patch' = 'post',
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method]('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  const body = await response.text()
  return body ? JSON.parse(body) : undefined
}
async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function circle(page: Page) {
  return write(page.request, '/circles', {
    name: '阅读细节-' + randomUUID().slice(0, 8),
    description: '',
    coverKey: 'coast',
  })
}
async function post(page: Page, circleId: number, body: string, extra = {}) {
  return write(page.request, '/posts', {
    kind: 'NOTE',
    visibility: 'CIRCLE',
    circleId,
    title: '',
    body,
    timeLabel: '',
    occurredOn: '2020-05-01',
    location: '',
    linkUrl: '',
    mediaIds: [],
    ...extra,
  })
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5203')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, '/auth/login', { username: 'demo', password: 'Between2026!' })
})

test('短换行正文被三行截断时始终提供全文入口', async ({ page }, info) => {
  const group = await circle(page)
  const body =
    '第一行，今天散步。\n第二行，树叶落了。\n第三行，天气很好。\n第四行，还想再走。\n第五行，故事未完。'
  expect(body.length).toBeLessThan(130)
  const item = await post(page, group.id, body)
  await page.setViewportSize({ width: 320, height: 900 })
  await ready(page, '/circles/' + group.id)
  const card = page.locator('[data-post-id="' + item.id + '"]')
  const text = card.locator('.post-text.clamped')
  await expect(text).toHaveText(body)
  const dimensions = await text.evaluate((node) => ({
    scrollHeight: node.scrollHeight,
    clientHeight: node.clientHeight,
    textLength: node.textContent?.length,
  }))
  await info.attach('短正文截断尺寸', {
    body: JSON.stringify(dimensions),
    contentType: 'application/json',
  })
  expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight + 1)
  await expect(card.getByRole('button', { name: '阅读全文', exact: true })).toBeVisible()
  await card.getByRole('button', { name: '阅读全文', exact: true }).click()
  await expect(
    page.getByRole('dialog').filter({ has: page.locator('#story-post-text') }),
  ).toContainText('第五行，故事未完。')
})

test('四档卡片按实际截断显示全文，宽度与字号变化后重新测量', async ({ page }, info) => {
  const group = await circle(page)
  const short = await post(page, group.id, '今天走了一会儿。')
  const narrow = await post(page, group.id, '一起走过的小路藏着春天的风景。'.repeat(6))
  const long = await post(page, group.id, 'a'.repeat(140))
  await ready(page, '/circles/' + group.id)
  const records = [short, narrow, long]
  const measurements = []
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    for (const item of records) {
      const card = page.locator('[data-post-id="' + item.id + '"]')
      const text = card.locator('.post-text.clamped')
      const clipped = await text.evaluate((node) => node.scrollHeight > node.clientHeight + 1)
      await expect
        .poll(() => card.locator('.post-detail-entry').textContent())
        .toBe(clipped ? '阅读全文' : '查看详情')
      measurements.push({ width, id: item.id, clipped, length: item.body.length })
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    )
    const card = page.locator('[data-post-id="' + short.id + '"]')
    for (const control of await card
      .locator('.post-actions button, .post-more-menu > summary')
      .all()) {
      const box = (await control.boundingBox())!
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
  }
  expect(measurements.find((row) => row.id === narrow.id && row.width === 320)?.clipped).toBe(true)
  expect(measurements.find((row) => row.id === long.id && row.width === 1440)?.clipped).toBe(false)
  const resized = page.locator('[data-post-id="' + long.id + '"]')
  await resized.locator('.post-body').evaluate((node) => {
    node.style.width = '100px'
  })
  await expect(resized.getByRole('button', { name: '阅读全文', exact: true })).toBeVisible()
  await resized.locator('.post-body').evaluate((node) => {
    node.style.removeProperty('width')
  })
  await expect(resized.getByRole('button', { name: '查看详情', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 900 })
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.keyboard.press('Escape')
  for (const item of records) {
    const card = page.locator('[data-post-id="' + item.id + '"]')
    await expect
      .poll(async () => {
        const clipped = await card
          .locator('.post-text')
          .evaluate((node) => node.scrollHeight > node.clientHeight + 1)
        return (
          (await card.locator('.post-detail-entry').textContent()) ===
          (clipped ? '阅读全文' : '查看详情')
        )
      })
      .toBe(true)
  }
  await info.attach('四档正文截断测量', {
    body: JSON.stringify(measurements),
    contentType: 'application/json',
  })
})

test('卡片保留互动文字和发生日期，置顶编辑收进更多且真实接口可用', async ({ page }, info) => {
  const group = await circle(page)
  const item = await post(page, group.id, '一条很短的日常。', { timeLabel: '傍晚' })
  await write(page.request, '/posts/' + item.id + '/comments', {
    body: '记得那天。',
    mentionUserIds: [],
  })
  await page.setViewportSize({ width: 390, height: 900 })
  await ready(page, '/circles/' + group.id)
  const card = page.locator('[data-post-id="' + item.id + '"]')
  await expect(card.locator('.post-name')).toBeVisible()
  await expect(card.locator('.post-meta')).toContainText('发布于')
  await expect(card.locator('.post-location')).toContainText('发生于 2020年5月1日 · 傍晚')
  await expect(card.getByRole('button', { name: '置顶记录', exact: true })).toBeHidden()
  await expect(card.getByRole('button', { name: /^评论，查看评论/ })).toHaveText('评论1')
  const like = card.getByRole('button', { name: /^喜欢这条记录/ })
  await expect(like).toHaveText('喜欢')
  await like.click()
  await expect(card.getByRole('button', { name: /^取消喜欢/ })).toHaveText('喜欢1')
  await card.getByRole('button', { name: '收藏记录', exact: true }).click()
  await expect(card.getByRole('button', { name: '已收藏，点击取消收藏', exact: true })).toHaveText(
    '已收藏',
  )
  await card.locator('.post-more-menu > summary').click()
  await card.getByRole('button', { name: '置顶记录', exact: true }).click()
  await expect(card.locator('.pin-badge')).toHaveText('置顶')
  if ((await card.locator('.post-more-menu').getAttribute('open')) === null)
    await card.locator('.post-more-menu > summary').click()
  await card.getByRole('button', { name: '取消置顶', exact: true }).click()
  await expect(card.locator('.pin-badge')).toHaveCount(0)
  if ((await card.locator('.post-more-menu').getAttribute('open')) === null)
    await card.locator('.post-more-menu > summary').click()
  await card.getByRole('button', { name: '编辑记录', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '编辑这件小事', exact: true })
  await editor.getByLabel('今天有什么想留住的？').fill('补记那个傍晚，一起散步。')
  await editor.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(editor).not.toBeVisible()
  await expect(card.locator('.post-text')).toHaveText('补记那个傍晚，一起散步。')
  await expect(card.locator('.post-meta')).not.toContainText('已编辑')
  await card.locator('.post-more-menu > summary').click()
  await expect(card.locator('.post-more-context')).toContainText('已编辑')
  await card.locator('.post-more-menu > summary').click()
  await card.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('record-card-390.png') })
  await card.getByRole('button', { name: /^评论，查看评论/ }).click()
  const detail = page.getByRole('dialog').filter({ has: page.locator('#story-post-text') })
  await expect(detail).toContainText('记得那天。')
  await expect(detail.locator('.post-location')).toContainText('发生于')
})

async function activity(
  page: Page,
  circleId: number,
  title = '一起散步',
  timing: 'upcoming' | 'ongoing' = 'upcoming',
) {
  const now = Math.floor(Date.now() / 60000) * 60000
  const startsAt = now + (timing === 'ongoing' ? -3600000 : 86400000)
  return write(page.request, '/circles/' + circleId + '/activities', {
    title,
    description: '走走聊聊。',
    location: '河边的小路',
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(startsAt + 7200000).toISOString(),
    requestKey: randomUUID(),
  })
}
async function openActivity(page: Page, circleId: number, id: number) {
  await ready(page, '/circles/' + circleId + '?tab=activities&activity=' + id)
  const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
  await expect(detail.locator('.activity-detail-overview h3')).toBeVisible()
  return detail
}
test('活动四档先报名后附件，空附件收成一行，管理按需展开', async ({ page }, info) => {
  const group = await circle(page)
  const item = await activity(page, group.id)
  const detail = await openActivity(page, group.id, item.id)
  const files = detail.getByRole('region', { name: '关联文件资料', exact: true })
  await expect(files).toContainText('暂无文件')
  await expect(files.locator('.library-empty')).toHaveCount(0)
  await expect(detail.getByLabel(/取消说明/)).toHaveCount(0)
  await expect(detail.getByRole('button', { name: '编辑活动', exact: true })).toBeHidden()
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    const response = detail.getByRole('region', { name: '我的报名', exact: true })
    expect(
      await response.evaluate(
        (node, selector) =>
          !!(
            node.compareDocumentPosition(document.querySelector(selector)!) &
            Node.DOCUMENT_POSITION_FOLLOWING
          ),
        '.activity-detail-modal .circle-files',
      ),
    ).toBe(true)
    expect((await response.boundingBox())!.y).toBeLessThan((await files.boundingBox())!.y)
    expect(await detail.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    for (const button of await response.getByRole('button').all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  }
  await page.setViewportSize({ width: 390, height: 900 })
  const options = detail.getByRole('group', { name: '回复参加状态', exact: true })
  for (const label of ['参加', '待定', '不参加']) {
    await options.getByRole('button', { name: label, exact: true }).click()
    await expect(options.getByRole('button', { name: label, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  }
  await detail.getByRole('button', { name: '撤回我的回复', exact: true }).click()
  await expect(detail).toContainText('我：还没回复')
  await detail.locator('.activity-management-menu > summary').click()
  await expect(detail.getByRole('button', { name: '编辑活动', exact: true })).toBeVisible()
  await expect(detail.getByLabel(/取消说明/)).toHaveCount(0)
  await detail.getByRole('button', { name: '取消活动', exact: true }).click()
  const reason = detail.getByLabel(/取消说明/)
  await expect(reason).toBeFocused()
  await reason.fill('临时有事')
  await detail.getByRole('button', { name: '保留活动', exact: true }).click()
  await expect(reason).toHaveCount(0)
  await detail.getByRole('button', { name: '取消活动', exact: true }).click()
  await expect(reason).toHaveValue('')
  await detail.locator('.activity-management-menu > summary').click()
  await expect(reason).toHaveCount(0)
  await detail.locator('.modal-inner').evaluate((node) => (node.scrollTop = 0))
  await page.screenshot({ path: info.outputPath('activity-detail-390.png') })
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
})

test('取消先显示原因再二次确认，关闭重开不保留草稿原因', async ({ page }) => {
  const group = await circle(page)
  const item = await activity(page, group.id, '计划有变的散步')
  let detail = await openActivity(page, group.id, item.id)
  await detail.locator('.activity-management-menu > summary').click()
  await detail.getByRole('button', { name: '取消活动', exact: true }).click()
  await detail.getByLabel(/取消说明/).fill('尚未提交的原因')
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  detail = await openActivity(page, group.id, item.id)
  await expect(detail.getByLabel(/取消说明/)).toHaveCount(0)
  await detail.locator('.activity-management-menu > summary').click()
  await detail.getByRole('button', { name: '取消活动', exact: true }).click()
  await expect(detail.getByLabel(/取消说明/)).toHaveValue('')
  await detail.getByLabel(/取消说明/).fill('临时有事，改天再约。')
  await detail.getByRole('button', { name: '继续取消活动', exact: true }).click()
  const confirm = page.getByRole('alertdialog', { name: '取消这次约定？', exact: true })
  await confirm.getByRole('button', { name: '保留约定', exact: true }).click()
  await expect(detail.locator('.activity-status')).toHaveText('还没开始')
  await detail.getByRole('button', { name: '继续取消活动', exact: true }).click()
  await confirm.getByRole('button', { name: '取消活动', exact: true }).click()
  await expect(detail).toContainText('这次约定已取消，报名已关闭。')
  await expect(detail).toContainText('临时有事，改天再约。')
  await expect(detail.getByLabel(/取消说明/)).toHaveCount(0)
  const current = await (
    await page.request.get('/api/circles/' + group.id + '/activities/' + item.id)
  ).json()
  expect(current.phase).toBe('CANCELLED')
})

test('活动管理中编辑与标记结束仍可用，完成后报名只读', async ({ page }) => {
  const group = await circle(page)
  const item = await activity(page, group.id, '编辑前的见面')
  let detail = await openActivity(page, group.id, item.id)
  await detail.locator('.activity-management-menu > summary').click()
  await detail.getByRole('button', { name: '编辑活动', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '编辑这次约定', exact: true })
  await editor.getByRole('textbox', { name: '活动名称', exact: true }).fill('修改后的见面')
  await editor.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '编辑这次约定', exact: true })).toBeHidden()
  detail = await openActivity(page, group.id, item.id)
  await expect(detail).toContainText('修改后的见面')
  const ongoing = await activity(page, group.id, '正在进行的见面', 'ongoing')
  detail = await openActivity(page, group.id, ongoing.id)
  if ((await detail.locator('.activity-management-menu').getAttribute('open')) === null)
    await detail.locator('.activity-management-menu > summary').click()
  await expect(detail.getByRole('button', { name: '标记结束', exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '标记结束', exact: true }).click()
  const confirm = page.getByRole('alertdialog', { name: '这次见面已经结束？', exact: true })
  await confirm.getByRole('button', { name: '标记结束', exact: true }).click()
  await expect(detail).toContainText('这次活动已结束，报名作为当时的约定保留。')
  await expect(detail.getByRole('button', { name: '写共同回忆', exact: true })).toBeVisible()
  await expect(
    detail
      .getByRole('group', { name: '回复参加状态' })
      .getByRole('button', { name: '参加', exact: true }),
  ).toBeDisabled()
})

test('空活动只保留一个发起活动入口，归档后不显示创建入口', async ({ page }) => {
  const group = await circle(page)
  await ready(page, '/circles/' + group.id + '?tab=activities')
  await expect(page.locator('.activity-empty')).toBeVisible()
  await expect(page.getByRole('button', { name: '发起活动', exact: true })).toHaveCount(1)
  await expect(page.locator('.activity-empty button')).toHaveCount(0)
  await page.getByRole('button', { name: '发起活动', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '约一次见面', exact: true })
  await expect(editor).toBeVisible()
  await editor.getByRole('button', { name: '关闭', exact: true }).click()
  await write(page.request, '/circles/' + group.id + '/archive', {})
  await page.reload()
  await expect(page.locator('.activity-archive-note')).toBeVisible()
  await expect(page.getByRole('button', { name: '发起活动', exact: true })).toHaveCount(0)
})

test('搜索摘要与长姓名圈名不丢全文，私密范围和键盘菜单保持可达', async ({ page }) => {
  const group = await circle(page)
  const item = await post(
    page,
    group.id,
    '一起走过的小路。'.repeat(40) + '寻找旧日春天' + '今天还有很多话想说。'.repeat(15),
  )
  await page.route('**/api/posts?**', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    if (Array.isArray(data.items))
      data.items = data.items.map((record: { id: number }) =>
        record.id === item.id
          ? {
              ...record,
              circleName: '这是一个很长很长的自定义圈子名称需要完整阅读',
              author: { ...item.author, displayName: '一位昵称很长需要完整显示的圈友' },
            }
          : record,
      )
    await route.fulfill({ response, json: data })
  })
  await page.setViewportSize({ width: 320, height: 900 })
  await ready(page, '/circles/' + group.id)
  let card = page.locator('[data-post-id="' + item.id + '"]')
  await expect(card.locator('.post-name')).toHaveText('一位昵称很长需要完整显示的圈友')
  expect(await card.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  const summary = card.locator('.post-more-menu > summary')
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(card.getByRole('button', { name: '置顶记录', exact: true })).toBeVisible()
  await summary.press('Enter')
  await ready(page, '/')
  const search = page.getByRole('searchbox', { name: '搜索有权限查看的记录', exact: true })
  await search.fill('寻找旧日春天')
  await search.press('Enter')
  card = page.locator('[data-post-id="' + item.id + '"]')
  await expect(card.locator('.post-text')).toContainText('寻找旧日春天')
  await expect(card.locator('.post-text mark')).toBeVisible()
  await expect(card.getByRole('button', { name: '阅读全文', exact: true })).toBeVisible()
  const privateItem = await post(page, group.id, '这是自己的补记。', {
    visibility: 'SELF',
    circleId: null,
  })
  await ready(page, '/profile')
  await expect(
    page.locator('[data-post-id="' + privateItem.id + '"] .post-private-context'),
  ).toHaveText('仅自己可见')
})

test('活动已有附件仍显示可下载内容，附件失败不挡报名且可重试', async ({ page }) => {
  const group = await circle(page)
  const item = await activity(page, group.id, '有行程的见面')
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const upload = await page.request.post('/api/circles/' + group.id + '/files', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: {
      file: { name: '行程.txt', mimeType: 'text/plain', buffer: Buffer.from('十点在河边见面。') },
      title: '河边集合说明',
      category: 'ITINERARY',
      description: '',
      note: '',
      activityId: item.id,
      requestKey: randomUUID(),
    },
  })
  await expect(upload).toBeOK()
  let fail = true
  await page.route('**/api/circles/' + group.id + '/files?**', async (route) => {
    if (fail) await route.fulfill({ status: 503, json: { message: '附件暂时无法加载' } })
    else await route.continue()
  })
  const detail = await openActivity(page, group.id, item.id)
  const files = detail.getByRole('region', { name: '关联文件资料', exact: true })
  await expect(files.getByRole('alert')).toBeVisible()
  await detail
    .getByRole('group', { name: '回复参加状态' })
    .getByRole('button', { name: '参加', exact: true })
    .click()
  await expect(detail).toContainText('我：参加')
  fail = false
  await files.getByRole('button', { name: '重新加载', exact: true }).click()
  await expect(files.locator('.library-card')).toContainText('河边集合说明')
  await expect(files).not.toHaveClass(/library-empty-collapsed/)
  await files.getByRole('button', { name: /河边集合说明/ }).click()
  const fileDetail = page.getByRole('dialog', { name: '文件详情与版本', exact: true })
  await expect(fileDetail).toContainText('行程.txt')
  await expect(fileDetail.getByRole('button', { name: '下载最新版', exact: true })).toBeVisible()
})

test('普通圈友可报名但没有活动管理，活动归档后只读', async ({ page, browser, baseURL }) => {
  const group = await circle(page)
  const invitation = await write(page.request, '/circles/' + group.id + '/invites')
  const context = await browser.newContext({ baseURL })
  try {
    const friend = await context.newPage()
    await write(friend.request, '/auth/login', { username: 'xiaolin', password: 'Between2026!' })
    await write(friend.request, '/invitations/' + invitation.token + '/accept')
    const { approvePending } = await import('./helpers/join-approval')
    await approvePending(page.request, friend.request, group.id)
    const item = await activity(page, group.id, '普通成员报名-' + randomUUID().slice(0, 6))
    const detail = await openActivity(friend, group.id, item.id)
    await expect(detail.locator('.activity-management-menu')).toHaveCount(0)
    await detail
      .getByRole('group', { name: '回复参加状态' })
      .getByRole('button', { name: '参加', exact: true })
      .click()
    await expect(detail).toContainText('我：参加')
  } finally {
    await context.close()
  }
  const archiveGroup = await circle(page)
  const archivedItem = await activity(page, archiveGroup.id)
  await write(page.request, '/circles/' + archiveGroup.id + '/archive', {})
  const detail = await openActivity(page, archiveGroup.id, archivedItem.id)
  await expect(detail.locator('.activity-management-menu')).toHaveCount(0)
  await expect(
    detail
      .getByRole('group', { name: '回复参加状态' })
      .getByRole('button', { name: '参加', exact: true }),
  ).toBeDisabled()
  await expect(detail.getByRole('button', { name: '添加文件', exact: true })).toHaveCount(0)
})

test('权限失效后清除活动报名名单和取消表单', async ({ page, browser, baseURL }) => {
  const owner = await browser.newContext({ baseURL })
  try {
    await write(owner.request, '/auth/login', { username: 'xiaolin', password: 'Between2026!' })
    const group = await write(owner.request, '/circles', {
      name: '权限回归-' + randomUUID().slice(0, 8),
      description: '',
      coverKey: 'coast',
    })
    const invitation = await write(owner.request, '/circles/' + group.id + '/invites')
    await write(page.request, '/invitations/' + invitation.token + '/accept')
    const { approvePending } = await import('./helpers/join-approval')
    await approvePending(owner.request, page.request, group.id)
    const item = await activity(page, group.id)
    const detail = await openActivity(page, group.id, item.id)
    await detail.locator('.activity-management-menu > summary').click()
    await detail.getByRole('button', { name: '取消活动', exact: true }).click()
    await detail.getByLabel(/取消说明/).fill('不应跨权限保留')
    const members = (await (
      await page.request.get('/api/circles/' + group.id + '/members')
    ).json()) as { user: { id: number; username: string } }[]
    const member = members.find((row) => row.user.username === 'demo')!
    const csrf = await (await owner.request.get('/api/auth/csrf')).json()
    await expect(
      await owner.request.delete('/api/circles/' + group.id + '/members/' + member.user.id, {
        headers: { [csrf.headerName]: csrf.token },
        data: { reason: '验证失去成员权限' },
      }),
    ).toBeOK()
    await detail.getByRole('button', { name: '继续取消活动', exact: true }).click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: '取消活动', exact: true })
      .click()
    await expect(detail.getByRole('group', { name: '回复参加状态' })).toHaveCount(0)
    await expect(detail.getByRole('button', { name: '继续取消活动', exact: true })).toHaveCount(0)
    await expect(detail.getByLabel(/取消说明/)).toHaveCount(0)
    await expect(detail.locator('.activity-participant-grid')).toHaveCount(0)
    await expect(detail.getByRole('alert')).toBeVisible()
  } finally {
    await owner.close()
  }
})
