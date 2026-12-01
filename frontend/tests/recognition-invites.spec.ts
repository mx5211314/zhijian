import { clickCircleManagement } from './helpers/circle-navigation'
import { approvePending } from './helpers/join-approval'
import { test, expect, type APIRequestContext } from '@playwright/test'
import type { User } from '../src/types'

async function write(
  request: APIRequestContext,
  method: 'post' | 'patch',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}

test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5174')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await expect(
    await write(page.request, 'post', '/api/auth/login', {
      username: 'demo',
      password: 'Between2026!',
    }),
  ).toBeOK()
})

test('邀请只供一人加入，成功后邀请者界面自动更新并生成下一位的新链接', async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  const first = await browser.newContext({ baseURL })
  const second = await browser.newContext({ baseURL })
  try {
    await page.goto('/circles/1')
    await clickCircleManagement(page, '邀请朋友')
    const dialog = page.getByRole('dialog', { name: '好朋友，就差你了' })
    await expect(dialog.getByText(/仅 1 人使用/)).toBeVisible()
    await expect(dialog.getByRole('button', { name: '复制链接', exact: true })).toBeEnabled()
    const link = await dialog.getByLabel('邀请链接').inputValue()
    const token = new URL(link).pathname.split('/').at(-1)!
    await dialog.screenshot({ path: testInfo.outputPath('invite-single-unused.png') })
    await expect(
      await write(first.request, 'post', '/api/auth/register', {
        username: 'invite1_' + Date.now(),
        password: 'InviteOnce2026!',
        confirmPassword: 'InviteOnce2026!',
        displayName: '第一位朋友',
        invitation: token,
      }),
    ).toBeOK()
    await page.bringToFront()
    await expect(dialog.getByText('这条邀请已成功使用')).toBeVisible({ timeout: 12000 })
    await expect(dialog.getByText(/第一位朋友 已提交申请/)).toBeVisible()
    await approvePending(page.request, first.request, 1)
    await expect(dialog.getByLabel('邀请链接')).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: '复制链接', exact: true })).toHaveCount(0)
    expect((await page.request.get('/api/invitations/' + token)).status()).toBe(410)
    await expect(
      await write(second.request, 'post', '/api/auth/register', {
        username: 'invite2_' + Date.now(),
        password: 'InviteOnce2026!',
        confirmPassword: 'InviteOnce2026!',
        displayName: '第二位朋友',
      }),
    ).toBeOK()
    expect(
      (await write(second.request, 'post', '/api/invitations/' + token + '/accept')).status(),
    ).toBe(410)
    expect(
      (await write(first.request, 'post', '/api/invitations/' + token + '/accept')).status(),
    ).toBe(200)
    await dialog.screenshot({ path: testInfo.outputPath('invite-single-used.png') })
    await dialog.getByRole('button', { name: '邀请下一位朋友', exact: true }).click()
    const nextLink = await dialog.getByLabel('邀请链接').inputValue()
    expect(nextLink).not.toBe(link)
    const nextToken = new URL(nextLink).pathname.split('/').at(-1)!
    await expect(
      await write(second.request, 'post', '/api/invitations/' + nextToken + '/accept'),
    ).toBeOK()
    await page.bringToFront()
    await expect(dialog.getByText('这条邀请已成功使用')).toBeVisible({ timeout: 12000 })
  } finally {
    await first.close()
    await second.close()
  }
})

test('两位账号同时使用同一邀请只能成功一位，失败账号不能读取圈子', async ({
  page,
  browser,
  baseURL,
}) => {
  const first = await browser.newContext({ baseURL })
  const second = await browser.newContext({ baseURL })
  try {
    const circle = await (
      await write(page.request, 'post', '/api/circles', {
        name: '单次并发邀请',
        description: '',
        coverKey: 'mountain',
      })
    ).json()
    const invite = await (
      await write(page.request, 'post', '/api/circles/' + circle.id + '/invites')
    ).json()
    expect(invite.maxUses).toBe(1)
    for (const [index, context] of [first, second].entries()) {
      await expect(
        await write(context.request, 'post', '/api/auth/register', {
          username: 'race' + index + '_' + Date.now(),
          password: 'InviteOnce2026!',
          confirmPassword: 'InviteOnce2026!',
          displayName: '并发朋友' + index,
        }),
      ).toBeOK()
    }
    const responses = await Promise.all(
      [first, second].map((context) =>
        write(context.request, 'post', '/api/invitations/' + invite.token + '/accept'),
      ),
    )
    expect(responses.map((response) => response.status()).sort()).toEqual([200, 410])
    const loser = responses[0]!.status() === 410 ? first : second
    expect((await loser.request.get('/api/circles/' + circle.id)).status()).toBe(404)
    const rows = await (await page.request.get('/api/circles/' + circle.id + '/invites')).json()
    expect(rows[0]).toMatchObject({ maxUses: 1, useCount: 1 })
    expect(rows[0].usedBy).toBeTruthy()
  } finally {
    await first.close()
    await second.close()
  }
})

test('图形标志代替单字，Xin 完整显示，收藏填充并在刷新和收藏页保留', async ({ page }, testInfo) => {
  const original: User = await (await page.request.get('/api/auth/me')).json()
  try {
    await expect(
      await write(page.request, 'patch', '/api/profile', {
        displayName: 'Xin',
        bio: original.bio,
        avatarColor: original.avatarColor,
      }),
    ).toBeOK()
    await page.goto('/profile')
    await expect(page.locator('.brand-symbol')).toHaveAttribute(
      'src',
      /brand-mark\.svg|data:image\/svg\+xml/,
    )
    await expect(page.locator('.brand-symbol')).toHaveAttribute('alt', '之间 · 共同空间标志')
    await page.locator('.brand').screenshot({ path: testInfo.outputPath('brand-new-logo.png') })
    expect((await page.request.get('/brand-mark.svg')).status()).toBe(200)
    await page.getByRole('button', { name: '编辑资料', exact: true }).click()
    const profile = page.getByRole('dialog', { name: '编辑个人资料' })
    await expect(profile.locator('.profile-avatar-preview .avatar')).toHaveText('Xin')
    await profile.screenshot({ path: testInfo.outputPath('xin-full-avatar.png') })
    await profile.getByRole('button', { name: '取消', exact: true }).click()
    const response = await write(page.request, 'post', '/api/posts', {
      kind: 'NOTE',
      visibility: 'SELF',
      title: '收藏状态回归',
      body: '保存后应该一眼看出来。',
      mediaIds: [],
      location: '',
      linkUrl: '',
      timeLabel: '',
    })
    await expect(response).toBeOK()
    const post = await response.json()
    await page.goto('/')
    const card = page.locator('[data-post-id="' + post.id + '"]')
    const bookmark = card.locator('.bookmark-action')
    await expect(bookmark.locator('svg')).toHaveAttribute('fill', 'none')
    await bookmark.click()
    await expect(bookmark).toHaveAttribute('aria-pressed', 'true')
    await expect(bookmark).toContainText('已收藏')
    await expect(bookmark.locator('svg')).toHaveAttribute('fill', 'currentColor')
    await page.mouse.move(0, 0)
    await expect(bookmark).toHaveCSS('background-color', 'rgb(231, 239, 223)')
    await card.screenshot({ path: testInfo.outputPath('bookmark-filled.png') })
    await page.reload()
    await expect(bookmark.locator('svg')).toHaveAttribute('fill', 'currentColor')
    await page.goto('/saved')
    await expect(bookmark).toContainText('已收藏')
    await bookmark.click()
    await expect(card).toHaveCount(0)
    await page.goto('/')
    await expect(bookmark).toHaveAttribute('aria-pressed', 'false')
    await expect(bookmark.locator('svg')).toHaveAttribute('fill', 'none')
    await page.route('**/api/posts/' + post.id + '/bookmark', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: '测试收藏失败' }),
      }),
    )
    await bookmark.click()
    await expect(page.getByRole('status').filter({ hasText: '测试收藏失败' })).toBeVisible()
    await expect(bookmark).toHaveAttribute('aria-pressed', 'false')
    await expect(bookmark.locator('svg')).toHaveAttribute('fill', 'none')
    await page.unroute('**/api/posts/' + post.id + '/bookmark')
  } finally {
    await expect(
      await write(page.request, 'patch', '/api/profile', {
        displayName: original.displayName,
        bio: original.bio,
        avatarColor: original.avatarColor,
      }),
    ).toBeOK()
  }
})
