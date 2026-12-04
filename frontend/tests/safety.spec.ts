import { selectOption } from './helpers/select-option'
import { approvePending } from './helpers/join-approval'
import { test, expect, type APIRequestContext } from '@playwright/test'
import type { Post } from '../src/types'

async function write(request: APIRequestContext, url: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request.post(url, { headers: { [csrf.headerName]: csrf.token }, data })
}

async function createNote(request: APIRequestContext, title: string, body: string): Promise<Post> {
  const response = await write(request, '/api/posts', {
    kind: 'NOTE',
    visibility: 'CIRCLE',
    circleId: 1,
    title,
    body,
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await expect(response).toBeOK()
  return response.json()
}

test('可以提交举报、屏蔽账号并从社区安全页解除屏蔽', async ({ page, browser }) => {
  await page.goto('/circles/1')
  await page.locator('.circle-manager-menu > summary').click()
  await page.getByRole('button', { name: '邀请朋友', exact: true }).click()
  const invitation = page.getByRole('dialog', { name: '好朋友，就差你了' })
  const inviteUrl = await invitation.getByLabel('邀请链接').inputValue()
  await invitation.getByRole('button', { name: '关闭', exact: true }).click()
  const ownerPost = await createNote(page.request, '圈主的屏蔽测试记录', '屏蔽后对方不能读取。')

  const friendContext = await browser.newContext()
  try {
    const friend = await friendContext.newPage()
    const username = 'safety_' + Date.now()
    const password = 'SafetyTest2026!'
    await friend.goto(inviteUrl)
    await friend.getByLabel('朋友怎么称呼你').fill('安全测试朋友')
    await friend.getByLabel('创建账号', { exact: true }).fill(username)
    await friend.getByLabel('设置密码', { exact: true }).fill(password)
    await friend.getByLabel('确认密码', { exact: true }).fill(password)
    await friend.getByLabel('我是谁 · 申请说明').fill('我是安全测试朋友')
    await friend.getByRole('button', { name: '注册并申请加入' }).click()
    await expect(friend).toHaveURL(/\/join-requests\?request=\d+$/)
    await approvePending(page.request, friendContext.request, 1)

    const post = await createNote(
      friend.request,
      '朋友的屏蔽测试记录',
      '专门用于确认举报和屏蔽流程。',
    )
    const displayName = '安全测试朋友'

    await page.goto('/')
    const card = page.locator('[data-post-id="' + post.id + '"]')
    await expect(card).toBeVisible()
    await card.locator('.post-more-menu > summary').click()
    await card.getByRole('button', { name: '举报来自' + displayName + '的记录' }).click()
    const report = page.getByRole('dialog', { name: '告诉我们哪里需要留意' })
    await selectOption(report.getByLabel('举报原因'), 'PRIVACY')
    await report.getByLabel('补充说明（可选）').fill('自动化测试举报，稍后可在个人安全页查看。')
    await report.getByRole('button', { name: '提交举报' }).click()
    await expect(report).not.toBeVisible()

    await page.goto('/community-safety')
    await expect(page.getByRole('heading', { name: '社区安全', exact: true })).toBeVisible()
    await expect(page.getByText('等待审核', { exact: true })).toBeVisible()
    await expect(page.getByText('自动化测试举报，稍后可在个人安全页查看。')).toBeVisible()

    await page.goto('/')
    const blockCard = page.locator('[data-post-id="' + post.id + '"]')
    await blockCard.locator('.post-more-menu > summary').click()
    await blockCard.getByRole('button', { name: '屏蔽' + displayName }).click()
    await page
      .getByRole('alertdialog', { name: '屏蔽「' + displayName + '」？' })
      .getByRole('button', { name: '屏蔽账号', exact: true })
      .click()
    await expect(page.locator('[data-post-id="' + post.id + '"]')).toHaveCount(0)
    expect((await friend.request.get('/api/circles/1')).status()).toBe(200)
    expect((await page.request.get('/api/posts/' + post.id)).status()).toBe(404)
    expect((await friend.request.get('/api/posts/' + ownerPost.id)).status()).toBe(404)
    expect((await friend.request.get('/api/posts/' + post.id)).status()).toBe(200)

    await page.goto('/community-safety')
    const blocked = page.getByRole('region', { name: '已屏蔽的账号' })
    await expect(blocked.getByText(displayName, { exact: true })).toBeVisible()
    await blocked.getByRole('button', { name: '解除屏蔽' }).click()
    await page
      .getByRole('alertdialog', { name: '解除对「' + displayName + '」的屏蔽？' })
      .getByRole('button', { name: '解除屏蔽', exact: true })
      .click()
    await expect(blocked.getByText(displayName, { exact: true })).toHaveCount(0)
    expect((await page.request.get('/api/posts/' + post.id)).status()).toBe(200)
    expect((await friend.request.get('/api/posts/' + ownerPost.id)).status()).toBe(200)
    await expect(page.getByText('等待审核', { exact: true })).toBeVisible()
  } finally {
    await friendContext.close()
  }
})

test('授权圈内审核员可在页面隐藏内容，举报人可看到处理结果', async ({ page, browser, baseURL }) => {
  await page.goto('/circles/1')
  await page.locator('.circle-manager-menu > summary').click()
  await expect(page.getByRole('button', { name: '邀请朋友', exact: true })).toBeVisible()
  const targetBody = '验证审核状态会同步到举报人侧。'
  const post = await createNote(page.request, '等待审核的浏览器测试记录', targetBody)
  const reporter = await browser.newContext({ baseURL })
  const reviewer = await browser.newContext({ baseURL })
  try {
    await expect(
      await write(reporter.request, '/api/auth/login', {
        username: 'ayu',
        password: 'Between2026!',
      }),
    ).toBeOK()
    await expect(
      await write(reviewer.request, '/api/auth/login', {
        username: 'xiaolin',
        password: 'Between2026!',
      }),
    ).toBeOK()
    await expect(
      await write(reporter.request, '/api/reports', {
        targetType: 'POST',
        targetId: post.id,
        reason: 'PRIVACY',
        details: '审核测试说明',
      }),
    ).toBeOK()

    const reviewPage = await reviewer.newPage()
    await reviewPage.goto('/community-safety')
    const queue = reviewPage.getByRole('region', { name: '审核队列', exact: true })
    const item = queue.getByRole('article').filter({ hasText: targetBody })
    await expect(item).toBeVisible()
    await item.getByLabel('处理说明（必填）').fill('测试环境验证隐藏流程。')
    await item.getByRole('button', { name: '隐藏内容' }).click()
    await expect(item).toHaveCount(0)
    expect((await page.request.get('/api/posts/' + post.id)).status()).toBe(404)

    const reporterPage = await reporter.newPage()
    await reporterPage.goto('/community-safety')
    const myReports = reporterPage.getByRole('region', { name: '我的举报' })
    await expect(myReports.getByText('已隐藏处理', { exact: true })).toBeVisible()
    await expect(reporterPage.getByRole('region', { name: '审核队列', exact: true })).toHaveCount(0)
  } finally {
    await reporter.close()
    await reviewer.close()
  }
})
