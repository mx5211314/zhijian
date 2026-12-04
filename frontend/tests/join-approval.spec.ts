import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import type { JoinRequest, Circle } from '../src/types'

async function write(request: APIRequestContext, path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request.post(path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function createCircle(request: APIRequestContext): Promise<Circle> {
  const response = await write(request, '/api/circles', {
    name: '只给认识的朋友',
    description: '认出你，再一起记录。',
    coverKey: 'forest',
  })
  await expect(response).toBeOK()
  return response.json()
}
async function invite(request: APIRequestContext, circleId: number) {
  const response = await write(request, '/api/circles/' + circleId + '/invites')
  await expect(response).toBeOK()
  return response.json()
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5174')
  await expect(
    await write(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' }),
  ).toBeOK()
})

test('邀请注册先待审，圈主从明显入口确认，申请人收到结果后才能读圈内故事', async ({
  page,
  browser,
  baseURL,
}, info) => {
  const circle = await createCircle(page.request),
    invitation = await invite(page.request, circle.id)
  const context = await browser.newContext({ baseURL })
  const friend = await context.newPage()
  try {
    const privatePost = await write(page.request, '/api/posts', {
      kind: 'NOTE',
      visibility: 'CIRCLE',
      circleId: circle.id,
      title: '圈子里的私密故事',
      body: '审批前不能读到',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    })
    await expect(privatePost).toBeOK()
    const post = await privatePost.json()
    await friend.goto('/invite/' + invitation.token)
    await expect(friend.getByText(/朋友确认后，才会开放圈内内容/)).toBeVisible()
    await friend.getByLabel('朋友怎么称呼你').fill('Xin')
    await friend.getByLabel('创建账号', { exact: true }).fill('approve_' + Date.now())
    await friend.getByLabel('设置密码', { exact: true }).fill('ApprovalFlow2026!')
    await friend.getByLabel('确认密码', { exact: true }).fill('ApprovalFlow2026!')
    await friend.getByLabel('我是谁 · 申请说明').fill('我是上次一起露营的 Xin，还记得那次下雨吗？')
    await friend.getByRole('button', { name: '注册并申请加入', exact: true }).click()
    await expect(friend).toHaveURL(/\/join-requests\?request=\d+$/)
    await expect(friend.getByText('等待确认', { exact: true })).toBeVisible()
    await expect(friend.getByRole('link', { name: '进入圈子', exact: true })).toHaveCount(0)
    expect((await friend.request.get('/api/posts/' + post.id)).status()).toBe(404)
    expect((await friend.request.get('/api/circles/' + circle.id + '/photos')).status()).toBe(404)
    await friend.reload()
    await expect(friend.getByText('等待确认', { exact: true })).toBeVisible()
    await page.goto('/circles/' + circle.id)
    await page.getByRole('link', { name: /入圈申请/ }).click()
    await expect(page.getByRole('article', { name: 'Xin的申请' })).toContainText(
      '我是上次一起露营的 Xin',
    )
    expect(
      (await (await page.request.get('/api/join-requests/summary')).json()).pendingCount,
    ).toBeGreaterThanOrEqual(1)
    await page.screenshot({ path: info.outputPath('manager-desktop.png'), fullPage: true })
    const audit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(audit.violations).toEqual([])
    await page.getByRole('button', { name: '通过Xin的申请', exact: true }).click()
    await page
      .getByRole('alertdialog', { name: '确认让「Xin」加入？' })
      .getByRole('button', { name: '确认通过', exact: true })
      .click()
    await expect(page.getByRole('status').filter({ hasText: 'Xin 已加入圈子' })).toBeVisible()
    await friend.reload()
    await expect(friend.getByText('已通过', { exact: true })).toBeVisible()
    await expect(friend.getByRole('link', { name: '进入圈子', exact: true })).toBeVisible()
    expect((await friend.request.get('/api/posts/' + post.id)).status()).toBe(200)
    expect(
      (await (await friend.request.get('/api/join-requests/summary')).json()).resultCount,
    ).toBe(0)
    await friend.getByRole('link', { name: '进入圈子', exact: true }).click()
    await expect(
      friend.getByRole('button', { name: '圈子里的私密故事', exact: true }),
    ).toBeVisible()
  } finally {
    await context.close()
  }
})

test('待审、拒绝说明、重新申请与撤回在手机上清晰显示，失败后可重试', async ({
  page,
  browser,
  baseURL,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const circle = await createCircle(page.request),
    invitation = await invite(page.request, circle.id)
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } })
  const friend = await context.newPage()
  try {
    await expect(
      await write(friend.request, '/api/auth/register', {
        username: 'reject_' + Date.now(),
        password: 'ApprovalFlow2026!',
        confirmPassword: 'ApprovalFlow2026!',
        displayName: '手机朋友',
      }),
    ).toBeOK()
    await friend.goto('/invite/' + invitation.token)
    await friend.getByLabel('我是谁 · 申请说明').fill('我换了昵称，是上次见面的朋友。')
    await friend.getByRole('button', { name: '提交入圈申请', exact: true }).click()
    await expect(friend.getByText('等待确认', { exact: true })).toBeVisible()
    const audit = await new AxeBuilder({ page: friend })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(audit.violations).toEqual([])
    expect(await friend.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    )
    await friend.screenshot({ path: info.outputPath('applicant-mobile.png'), fullPage: true })
    await page.goto('/circles/' + circle.id + '/requests')
    await page.getByRole('button', { name: '拒绝', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '拒绝这次申请', exact: true })
    await dialog.getByLabel(/处理说明/).fill('请先私下联系我确认一下身份。')
    let failed = false
    await page.route('**/join-requests/*/decision', async (route) => {
      if (!failed) {
        failed = true
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ message: '服务暂时不可用' }),
        })
      } else await route.continue()
    })
    await dialog.getByRole('button', { name: '确认拒绝', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('服务暂时不可用')
    await expect(dialog.getByLabel(/处理说明/)).toHaveValue('请先私下联系我确认一下身份。')
    await dialog.getByRole('button', { name: '确认拒绝', exact: true }).click()
    await expect(dialog).not.toBeVisible()
    await friend.getByRole('button', { name: '检查最新状态', exact: true }).click()
    await expect(friend.getByText('未通过', { exact: true })).toBeVisible()
    await expect(friend.getByText('处理说明：请先私下联系我确认一下身份。')).toBeVisible()
    expect((await friend.request.get('/api/circles/' + circle.id)).status()).toBe(404)
    const next = await invite(page.request, circle.id)
    await friend.goto('/invite/' + next.token)
    await friend.getByLabel('我是谁 · 申请说明').fill('已经联系你了，再申请一次。')
    await friend.getByRole('button', { name: '提交入圈申请', exact: true }).click()
    await expect(friend.getByText('等待确认', { exact: true })).toBeVisible()
    await friend.getByRole('button', { name: '撤回申请', exact: true }).click()
    await friend
      .getByRole('alertdialog', { name: '撤回这次入圈申请？' })
      .getByRole('button', { name: '撤回申请', exact: true })
      .click()
    await expect(friend.getByText('已撤回', { exact: true })).toBeVisible()
    expect((await friend.request.get('/api/circles/' + circle.id)).status()).toBe(404)
    await friend.setViewportSize({ width: 320, height: 740 })
    expect(await friend.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    )
  } finally {
    await context.close()
  }
})

test('通知铃铛显示管理待办与申请结果，普通成员不能审批', async ({ page, browser, baseURL }) => {
  const circle = await createCircle(page.request),
    invitation = await invite(page.request, circle.id)
  const context = await browser.newContext({ baseURL })
  const friend = await context.newPage()
  try {
    await expect(
      await write(friend.request, '/api/auth/register', {
        username: 'notice_' + Date.now(),
        password: 'ApprovalFlow2026!',
        confirmPassword: 'ApprovalFlow2026!',
        displayName: '申请通知朋友',
      }),
    ).toBeOK()
    const response = await write(
      friend.request,
      '/api/invitations/' + invitation.token + '/accept',
      { message: '认识的朋友' },
    )
    await expect(response).toBeOK()
    const row: JoinRequest = await response.json()
    await page.goto('/circles')
    await page.getByRole('button', { name: '查看通知', exact: true }).click()
    const preview = page.getByRole('region', { name: '通知预览', exact: true })
    await preview.getByRole('button', { name: '筛选', exact: true }).click()
    await preview.getByRole('combobox', { name: '通知分类', exact: true }).click()
    await page.getByRole('listbox', { name: '通知分类', exact: true }).getByRole('option', { name: /^入圈申请/ }).click()
    await preview.getByRole('link', { name: /^申请通知朋友 想加入/ }).click()
    await expect(page.getByRole('article', { name: '申请通知朋友的申请' })).toBeVisible()
    await expect(
      await write(
        page.request,
        '/api/circles/' + circle.id + '/join-requests/' + row.id + '/decision',
        { decision: 'APPROVE' },
      ),
    ).toBeOK()
    expect(
      (
        await write(
          friend.request,
          '/api/circles/' + circle.id + '/join-requests/' + row.id + '/decision',
          { decision: 'REJECT' },
        )
      ).status(),
    ).toBe(403)
    await friend.goto('/notifications?tab=requests')
    await friend.getByRole('link', { name: /只给认识的朋友 · 已通过/ }).click()
    await expect(friend.getByText('已通过', { exact: true })).toBeVisible()
    await expect
      .poll(
        async () =>
          (await (await friend.request.get('/api/join-requests/summary')).json()).resultCount,
      )
      .toBe(0)
  } finally {
    await context.close()
  }
})
