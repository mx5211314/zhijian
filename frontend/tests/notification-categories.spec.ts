import { openAccessibility } from './helpers/accessibility'
import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test.beforeEach(async ({ page }) => {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  await expect(
    await page.request.post('/api/auth/login', {
      data: { username: 'demo', password: 'Between2026!' },
      headers: { [csrf.headerName]: csrf.token },
    }),
  ).toBeOK()
})
const labels = [
  '评论与回复',
  '@提及',
  '共同回忆补充',
  '活动报名',
  '入圈申请',
  '系统公告',
  '账号安全',
]
const categories = [
  'comments',
  'mentions',
  'contributions',
  'activities',
  'requests',
  'announcements',
  'security',
]

test('七类通知可切换，刷新保留分类，手机和大字模式不溢出', async ({ page }, info) => {
  await page.goto('/notifications')
  const group = page.getByRole('group', { name: '通知分类', exact: true })
  for (let i = 0; i < labels.length; i++) {
    const button = group.getByRole('button', { name: new RegExp('^' + labels[i]) })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(new RegExp('tab=' + categories[i]))
  }
  await page.reload()
  await expect(group.getByRole('button', { name: /^账号安全/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.screenshot({ path: info.outputPath('categories-desktop.png'), fullPage: true })
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.keyboard.press('Escape')
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const sizes = await group.getByRole('button').evaluateAll((buttons) =>
      buttons.map((button) => {
        const rect = button.getBoundingClientRect()
        return {
          fits: button.scrollWidth <= button.clientWidth + 1,
          height: rect.height,
          whiteSpace: getComputedStyle(button).whiteSpace,
        }
      }),
    )
    for (const size of sizes) {
      expect(size.fits).toBe(true)
      expect(size.height).toBeGreaterThanOrEqual(44)
      expect(size.whiteSpace).toBe('nowrap')
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: info.outputPath('categories-mobile.png'), fullPage: true })
})

async function mutation(page: Page, method: string, path: string, data?: unknown) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const response = await page.request.fetch(path, {
    method,
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return response
}

test('真实报名产生分类通知，重复状态不重复，已读不影响评论分类', async ({ page, browser }) => {
  const title = '分类验收见面 ' + randomUUID().slice(0, 8)
  const circle = await (
    await mutation(page, 'POST', '/api/circles', {
      name: '分类验收 ' + randomUUID().slice(0, 6),
      description: '',
      coverKey: 'forest',
    })
  ).json()
  const invite = await (
    await mutation(page, 'POST', `/api/circles/${circle.id}/invites`, {
      maxUses: 5,
      expiresInDays: 7,
    })
  ).json()
  const start = new Date(Date.now() + 3 * 86400000)
  start.setUTCSeconds(0, 0)
  const end = new Date(start.getTime() + 7200000)
  const activity = await (
    await mutation(page, 'POST', `/api/circles/${circle.id}/activities`, {
      title,
      description: '报名通知测试',
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      location: '公园',
      requestKey: randomUUID(),
    })
  ).json()
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:5196' }),
    friend = await other.newPage()
  try {
    await mutation(friend, 'POST', '/api/auth/register', {
      username: 'nc_' + randomUUID().slice(0, 8),
      password: 'Between2026!',
      confirmPassword: 'Between2026!',
      displayName: '报名朋友',
    })
    const token = invite.token ?? invite.path?.split('/').pop() ?? invite.url?.split('/').pop()
    expect(token).toBeTruthy()
    const application = await (
      await mutation(friend, 'POST', `/api/invitations/${token}/accept`, {})
    ).json()
    await mutation(
      page,
      'POST',
      `/api/circles/${circle.id}/join-requests/${application.id}/decision`,
      { decision: 'APPROVE', note: '' },
    )
    const responsePath = `/api/circles/${circle.id}/activities/${activity.id}/response`
    const baseline = await (await page.request.get('/api/notifications/categories')).json()
    await mutation(friend, 'PUT', responsePath, { response: 'GOING' })
    await mutation(friend, 'PUT', responsePath, { response: 'GOING' })
    const before = await (await page.request.get('/api/notifications/categories')).json()
    expect(before.activities).toBe(baseline.activities + 1)
    await page.goto('/notifications?tab=activities')
    await expect(page.getByRole('region', { name: '活动报名通知' })).toContainText(title)
    await expect(
      page
        .getByRole('region', { name: '活动报名通知' })
        .locator('.notification-item')
        .filter({ hasText: title }),
    ).toHaveCount(1)
    await page.getByRole('button', { name: '本页标为已读', exact: true }).click()
    await expect
      .poll(async () =>
        (await (await page.request.get('/api/occasion-notices/registrations')).json()).items
          .filter((item: { activityId: number }) => item.activityId === activity.id)
          .map((item: { read: boolean }) => item.read),
      )
      .toEqual([true])
    const after = await (await page.request.get('/api/notifications/categories')).json()
    expect(after.comments).toBe(before.comments)
    expect(after.mentions).toBe(before.mentions)
    await mutation(friend, 'DELETE', responsePath)
    await page
      .getByRole('region', { name: '活动报名通知' })
      .getByRole('button', { name: '刷新通知', exact: true })
      .click()
    await expect(page.getByRole('region', { name: '活动报名通知' })).toContainText('撤回')
  } finally {
    await other.close()
  }
})

test('报名分类加载失败有重试入口，切换后迟到响应不串类', async ({ page }) => {
  let failing = true
  let delay = false
  let release!: () => void
  let started!: () => void
  let settled!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const pending = new Promise<void>((resolve) => {
    started = resolve
  })
  const completed = new Promise<void>((resolve) => {
    settled = resolve
  })
  await page.route('**/api/occasion-notices/registrations*', async (route) => {
    if (failing) return route.fulfill({ status: 503, json: { message: '报名消息暂时无法读取' } })
    if (delay) {
      started()
      await gate
      try {
        await route.fulfill({ json: { items: [], unreadCount: 0 } })
      } finally {
        settled()
      }
      return
    }
    return route.fulfill({ json: { items: [], unreadCount: 0 } })
  })
  await page.goto('/notifications?tab=activities')
  const list = page.getByRole('region', { name: '活动报名通知' })
  await expect(list.getByRole('alert')).toBeVisible()
  failing = false
  await list.getByRole('button', { name: '重新加载通知', exact: true }).click()
  await expect(list).toContainText('暂时没有活动报名通知')
  delay = true
  await list.getByRole('button', { name: '刷新通知', exact: true }).click()
  await pending
  await page
    .getByRole('group', { name: '通知分类', exact: true })
    .getByRole('button', { name: /^账号安全/ })
    .click()
  await expect(page.getByRole('region', { name: '近期安全操作记录' })).toBeVisible()
  release()
  await completed
  await expect(page.getByRole('region', { name: '近期安全操作记录' })).toBeVisible()
  await expect(list).toHaveCount(0)
})

test('真实评论、提及和共同补充按分类展示，打开评论不消耗其他类别', async ({ page, browser }) => {
  const me = await (await page.request.get('/api/auth/me')).json()
  const circles = await (await page.request.get('/api/circles')).json()
  const circleId = circles.find((circle: { name: string }) => circle.name === '周末出逃计划').id
  const marker = randomUUID().slice(0, 8)
  const story = await (
    await mutation(page, 'POST', '/api/posts', {
      kind: 'MEMORY',
      visibility: 'CIRCLE',
      circleId,
      title: '分类回忆 ' + marker,
      body: '一起记下这一天。',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    })
  ).json()
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5196' })
  const friend = await context.newPage()
  try {
    await mutation(friend, 'POST', '/api/auth/login', {
      username: 'xiaolin',
      password: 'Between2026!',
    })
    await mutation(friend, 'POST', '/api/posts/' + story.id + '/comments', {
      body: '评论正文 ' + marker,
    })
    await mutation(friend, 'POST', '/api/posts/' + story.id + '/contributions', {
      body: '共同补充 ' + marker,
      mediaIds: [],
    })
    const otherStory = await (
      await mutation(friend, 'POST', '/api/posts', {
        kind: 'MEMORY',
        visibility: 'CIRCLE',
        circleId,
        title: '提及来源 ' + marker,
        body: '朋友发起的记录。',
        timeLabel: '',
        location: '',
        linkUrl: '',
        mediaIds: [],
      })
    ).json()
    await mutation(friend, 'POST', '/api/posts/' + otherStory.id + '/comments', {
      body: '提及正文 ' + marker,
      mentionUserIds: [me.id],
    })
    const rows: Record<string, number> = {}
    for (const [category, text, kind] of [
      ['comments', '评论正文 ', 'COMMENT'],
      ['mentions', '提及正文 ', 'MENTION'],
      ['contributions', '共同补充 ', 'CONTRIBUTION'],
    ]) {
      const data = await (
        await page.request.get('/api/notifications/groups/page?category=' + category)
      ).json()
      const item = data.items.find(
        (group: { latest: { body: string } }) => group.latest.body === text + marker,
      )
      expect(item).toBeTruthy()
      expect(item.latest.kind).toBe(kind)
      rows[category] = item.latest.id
      await page.goto('/notifications?tab=' + category)
      await expect(
        page.locator('.response-group .notification-item').filter({ hasText: text + marker }),
      ).toBeVisible()
      for (const other of ['评论正文 ', '提及正文 ', '共同补充 '].filter(
        (value) => value !== text,
      )) {
        await expect(
          page.locator('.response-group .notification-item').filter({ hasText: other + marker }),
        ).toHaveCount(0)
      }
    }
    await page.goto('/notifications?tab=comments')
    await page
      .locator('.response-group .notification-item')
      .filter({ hasText: '评论正文 ' + marker })
      .click()
    await expect(page.locator('dialog[open]')).toBeVisible()
    await expect
      .poll(
        async () =>
          (await (await page.request.get('/api/notifications/' + rows.comments)).json()).read,
      )
      .toBe(true)
    for (const category of ['mentions', 'contributions']) {
      expect(
        (await (await page.request.get('/api/notifications/' + rows[category])).json()).read,
      ).toBe(false)
    }
  } finally {
    await context.close()
  }
})
