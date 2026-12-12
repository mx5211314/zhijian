import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'

async function write(request: APIRequestContext, method: 'post' | 'put' | 'delete', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  const body = await response.text()
  return body ? JSON.parse(body) : undefined
}

async function settings(request: APIRequestContext) {
  const response = await request.get('/api/notifications/preferences')
  await expect(response).toBeOK()
  return response.json()
}

test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe(process.env.BETWEEN_NOTIFICATION_E2E_URL ?? 'http://127.0.0.1:5174')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, 'post', '/api/auth/login', { username: 'demo', password: 'Between2026!' })
  const view = await settings(page.request)
  await write(page.request, 'put', '/api/notifications/preferences', {
    ...view.settings, commentEnabled: true, replyEnabled: true, mentionEnabled: true,
    contributionEnabled: true, activityEnabled: true, anniversaryEnabled: true,
    inAppEnabled: true, emailEnabled: false, announcementInApp: true, announcementEmail: false,
    quietEnabled: false, quietStart: '22:00', quietEnd: '08:00', timeZone: 'Asia/Shanghai', repeatMinutes: 30,
  })
  for (const circle of view.circles) {
    if (circle.muted) await write(page.request, 'delete', `/api/notifications/circles/${circle.circleId}/mute`)
  }
})

test('关闭提醒后消息仍未读可查看，恢复分类和渠道立即恢复角标', async ({ page, playwright, baseURL }) => {
  const circles = await (await page.request.get('/api/circles')).json()
  const circle = circles.find((item: { name: string }) => item.name === '周末出逃计划')
  const post = await write(page.request, 'post', '/api/posts', {
    kind: 'NOTE', visibility: 'CIRCLE', circleId: circle.id, title: '提醒留存验收 ' + randomUUID().slice(0, 8),
    body: '保留消息与未读状态', timeLabel: '', location: '', linkUrl: '', mediaIds: [],
  })
  const commentBody = '关闭提醒仍然能看到这句留言 ' + post.id
  const friend = await playwright.request.newContext({ baseURL })
  try {
    await write(friend, 'post', '/api/auth/login', { username: 'xiaolin', password: 'Between2026!' })
    await write(friend, 'post', `/api/posts/${post.id}/comments`, { body: commentBody })
    const notifications = await (await page.request.get('/api/notifications')).json()
    const message = notifications.find((item: { postId: number }) => item.postId === post.id)
    expect(message.read).toBe(false)
    await page.goto('/notifications?tab=responses')
    await expect(page.getByText(commentBody, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '提醒设置', exact: true }).click()
    const panel = page.getByRole('dialog', { name: '提醒设置', exact: true })
    await panel.getByRole('switch', { name: '评论提醒', exact: true }).uncheck()
    await panel.locator('.settings-save > button[type="submit"]').click()
    await expect(panel.getByRole('status')).toContainText('提醒设置已保存')
    expect((await (await page.request.get('/api/notifications/attention')).json()).responseIds).not.toContain(message.id)
    expect((await (await page.request.get('/api/notifications')).json()).find((item: { id: number }) => item.id === message.id).read).toBe(false)
    await panel.getByRole('switch', { name: '评论提醒', exact: true }).check()
    await panel.getByRole('button', { name: '接收方式', exact: true }).click()
    await panel.getByRole('switch', { name: '站内提醒', exact: true }).uncheck()
    await panel.locator('.settings-save > button[type="submit"]').click()
    await expect(panel.locator('.settings-save > button[type="submit"]')).toBeDisabled()
    expect((await (await page.request.get('/api/notifications/attention')).json()).responseIds).toEqual([])
    await panel.getByRole('switch', { name: '站内提醒', exact: true }).check()
    await panel.locator('.settings-save > button[type="submit"]').click()
    await expect(panel.locator('.settings-save > button[type="submit"]')).toBeDisabled()
    expect((await (await page.request.get('/api/notifications/attention')).json()).responseIds).toContain(message.id)
    await panel.getByRole('button', { name: '关闭', exact: true }).click()
    await expect(page.locator('.notification-trigger .notification-count')).toBeVisible()
    await expect(page.getByText(commentBody, { exact: true })).toBeVisible()
  } finally {
    await friend.dispose()
    await write(page.request, 'delete', `/api/posts/${post.id}`)
  }
})

test('保存失败保留选择可重试，并发冲突可加载最新设置', async ({ page }) => {
  await page.goto('/notifications?settings=1')
  const panel = page.getByRole('dialog', { name: '提醒设置', exact: true })
  let failSave = true
  await page.route('**/api/notifications/preferences', async route => {
    if (route.request().method() === 'PUT' && failSave) {
      failSave = false
      await route.fulfill({ status: 503, json: { message: '设置暂未保存，请重试' } })
    } else await route.continue()
  })
  await panel.getByRole('switch', { name: '回复提醒', exact: true }).uncheck()
  await panel.locator('.settings-save > button[type="submit"]').click()
  await expect(panel.getByRole('alert')).toContainText('设置暂未保存')
  await expect(panel.getByRole('switch', { name: '回复提醒', exact: true })).not.toBeChecked()
  expect((await settings(page.request)).settings.replyEnabled).toBe(true)
  await panel.locator('.settings-save > button[type="submit"]').click()
  await expect(panel.getByRole('status')).toContainText('提醒设置已保存')
  expect((await settings(page.request)).settings.replyEnabled).toBe(false)
  const latest = await settings(page.request)
  await write(page.request, 'put', '/api/notifications/preferences', { ...latest.settings, mentionEnabled: false })
  await panel.getByRole('switch', { name: '评论提醒', exact: true }).uncheck()
  await panel.locator('.settings-save > button[type="submit"]').click()
  await expect(panel.getByRole('alert')).toContainText('另一处修改')
  await panel.getByRole('button', { name: '重新加载最新设置', exact: true }).click()
  await expect(panel.getByRole('switch', { name: '@提及提醒', exact: true })).not.toBeChecked()
  await expect(panel.getByRole('switch', { name: '评论提醒', exact: true })).toBeChecked()
  await expect(panel.locator('.settings-save > button[type="submit"]')).toBeDisabled()
})

test('圈子免打扰立即生效，保留未保存分类，手机端可操作且无横向溢出', async ({ page }, testInfo) => {
  await page.goto('/notifications?settings=1')
  const panel = page.getByRole('dialog', { name: '提醒设置', exact: true })
  await panel.getByRole('button', { name: '接收方式', exact: true }).click()
  await expect(panel.getByRole('switch', { name: '订阅邮件摘要', exact: true })).toBeDisabled()
  await expect(panel.getByRole('switch', { name: '订阅公告邮件', exact: true })).toBeDisabled()
  await panel.getByRole('button', { name: '消息类型', exact: true }).click()
  await panel.getByRole('switch', { name: '评论提醒', exact: true }).uncheck()
  await panel.getByRole('button', { name: '圈子免打扰', exact: true }).click()
  const circle = panel.locator('.settings-circle').filter({ has: page.getByText('周末出逃计划', { exact: true }) })
  await selectOption(circle.getByRole('combobox'), '0')
  await circle.getByRole('button', { name: '暂停周末出逃计划提醒', exact: true }).click()
  await expect(circle).toContainText('手动恢复前暂停')
  await panel.getByRole('button', { name: '消息类型', exact: true }).click()
  await expect(panel.getByRole('switch', { name: '评论提醒', exact: true })).not.toBeChecked()
  await panel.getByRole('button', { name: '圈子免打扰', exact: true }).click()
  expect((await settings(page.request)).settings.commentEnabled).toBe(true)
  await circle.getByRole('button', { name: '恢复周末出逃计划提醒', exact: true }).click()
  await expect(circle).toContainText('正常接收提醒')
  await selectOption(circle.getByRole('combobox'), '60')
  await circle.getByRole('button', { name: '暂停周末出逃计划提醒', exact: true }).click()
  await expect(circle).toContainText('暂停至 ')
  const muted = (await settings(page.request)).circles.find((item: { circleId: number; circleName: string }) => item.circleName === '周末出逃计划')
  expect(muted.mutedUntil).toMatch(/Z$/)
  const expectedUntil = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Shanghai' }).format(new Date(muted.mutedUntil))
  await expect(circle).toContainText('暂停至 ' + expectedUntil)
  await circle.getByRole('button', { name: '恢复周末出逃计划提醒', exact: true }).click()
  await expect(circle).toContainText('正常接收提醒')
  await panel.getByRole('button', { name: '安静时段', exact: true }).click()
  await panel.getByRole('switch', { name: '开启安静时段', exact: true }).check()
  await panel.getByLabel('开始时间', { exact: true }).fill('08:00')
  await panel.getByLabel('结束时间', { exact: true }).fill('08:00')
  await panel.locator('.settings-save > button[type="submit"]').click()
  await expect(panel.getByRole('alert')).toContainText('开始和结束时间不能相同')
  await panel.getByLabel('开始时间', { exact: true }).fill('22:00')
  await selectOption(panel.getByLabel('时间所在地区', { exact: true }), 'America/New_York')
  await selectOption(panel.getByLabel('减少重复提醒', { exact: true }), '60')
  await panel.locator('.settings-save > button[type="submit"]').click()
  await expect(panel.locator('.settings-save > button[type="submit"]')).toBeDisabled()
  const saved = (await settings(page.request)).settings
  expect(saved).toMatchObject({ commentEnabled: false, quietEnabled: true, timeZone: 'America/New_York', repeatMinutes: 60 })
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    await expect(panel.locator('.settings-save > button[type="submit"]')).toBeDisabled()
    if (width === 1440) {
      await panel.evaluate(element => { element.scrollTop = 0 })
      await panel.screenshot({ path: testInfo.outputPath('notification-settings-desktop.png') })
    }
  }
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([])
  await panel.evaluate(element => { element.scrollTop = 0 })
  await panel.screenshot({ path: testInfo.outputPath('notification-settings-mobile.png') })
  await panel.getByRole('button', { name: '关闭', exact: true }).click()
  for (const button of await page.getByRole('group', { name: '通知分类', exact: true }).getByRole('button').all()) {
    const bounds = await button.boundingBox()
    expect(bounds!.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320)
  }
})

test('验证邮箱后可主动订阅与退订，刷新保留渠道选择，摘要投递到本地邮箱', async ({ page, playwright, baseURL }) => {
  const username = 'notice_' + randomUUID().replaceAll('-', '').slice(0, 16)
  const email = username + '@example.test', password = 'NoticeMail2026!'
  await write(page.request, 'post', '/api/auth/logout')
  await write(page.request, 'post', '/api/auth/register', { username, password, confirmPassword: password, displayName: '提醒验收' })
  const challenge = await write(page.request, 'post', '/api/auth/email/code', { email, currentPassword: password })
  let code = ''
  await expect.poll(async () => {
    const mailbox = process.env.BETWEEN_NOTIFICATION_MAILBOX_URL ?? 'http://127.0.0.1:18084'
    const inbox = await (await page.request.get(mailbox + '/messages?email=' + encodeURIComponent(email))).json()
    code = inbox.messages.at(-1)?.code ?? ''
    return code.length
  }).toBe(6)
  await write(page.request, 'post', '/api/auth/email/verify', { challengeId: challenge.challengeId, code, currentPassword: password })
  await page.goto('/notifications?settings=1')
  const panel = page.getByRole('dialog', { name: '提醒设置', exact: true })
  const summary = panel.getByRole('switch', { name: '订阅邮件摘要', exact: true })
  await panel.getByRole('button', { name: '接收方式', exact: true }).click()
  await expect(summary).toBeEnabled()
  await expect(summary).not.toBeChecked()
  await summary.check()
  await panel.getByRole('switch', { name: '订阅公告邮件', exact: true }).check()
  await panel.getByRole('switch', { name: '站内提醒', exact: true }).uncheck()
  await panel.locator('.settings-save > button[type="submit"]').click()
  await expect(panel.getByRole('status')).toContainText('提醒设置已保存')
  expect((await settings(page.request)).settings).toMatchObject({ emailEnabled: true, announcementEmail: true, inAppEnabled: false })
  await page.reload()
  await panel.getByRole('button', { name: '接收方式', exact: true }).click()
  await expect(summary).toBeChecked()
  await expect(panel.getByRole('switch', { name: '站内提醒', exact: true })).not.toBeChecked()
  const creator = await playwright.request.newContext({ baseURL })
  try {
    await write(creator, 'post', '/api/auth/login', { username: 'demo', password: 'Between2026!' })
    const publish = async (title: string) => {
      const draft = await write(creator, 'post', '/api/admin/announcements', {
        content: { title, summary: '', body: '本地测试公告', kind: 'UPDATE', occurredOn: new Date().toISOString().slice(0, 10), historical: false },
        requestKey: randomUUID(),
      })
      return write(creator, 'post', `/api/admin/announcements/${draft.id}/publish`, { revision: draft.revision })
    }
    const inbox = async () => {
      const mailbox = process.env.BETWEEN_NOTIFICATION_MAILBOX_URL ?? 'http://127.0.0.1:18084'
      return (await (await page.request.get(mailbox + '/messages?email=' + encodeURIComponent(email))).json()).messages as { kind?: string; count?: number }[]
    }
    await summary.uncheck()
    await panel.getByRole('switch', { name: '订阅公告邮件', exact: true }).uncheck()
    await panel.locator('.settings-save > button[type="submit"]').click()
    await expect(panel.locator('.settings-save > button[type="submit"]')).toBeDisabled()
    expect((await settings(page.request)).settings).toMatchObject({ emailEnabled: false, announcementEmail: false })
    await publish('退订后公告 ' + randomUUID().slice(0, 8))
    // 首次投递前退订，不受已投递邮件的一分钟节流干扰。
    const observeUntil = Date.now() + 2500
    await expect.poll(async () => {
      const count = (await inbox()).filter(item => item.kind === 'notification').length
      expect(count).toBe(0)
      return Date.now()
    }, { timeout: 5000, intervals: [1000] }).toBeGreaterThan(observeUntil)
    await summary.check()
    await panel.getByRole('switch', { name: '订阅公告邮件', exact: true }).check()
    await panel.locator('.settings-save > button[type="submit"]').click()
    await expect(panel.locator('.settings-save > button[type="submit"]')).toBeDisabled()
    await publish('重新订阅后公告 ' + randomUUID().slice(0, 8))
    await expect.poll(async () => (await inbox()).filter(item => item.kind === 'notification').length).toBe(1)
    expect((await inbox()).find(item => item.kind === 'notification')?.count).toBe(1)
    await summary.uncheck()
    await panel.getByRole('switch', { name: '订阅公告邮件', exact: true }).uncheck()
    await panel.locator('.settings-save > button[type="submit"]').click()
    await expect(panel.locator('.settings-save > button[type="submit"]')).toBeDisabled()
    expect((await settings(page.request)).settings).toMatchObject({ emailEnabled: false, announcementEmail: false })
  } finally { await creator.dispose() }
})
