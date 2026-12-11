import { test, expect, type Page } from '@playwright/test'
import type { Circle, Post, User } from '../src/types'

const user: User = { id: 1, username: 'feedback-test', displayName: '提示验证', bio: '', avatarColor: 'sage' }
const circle: Circle = {
  id: 1, name: '错误反馈测试圈子', description: '', coverKey: 'coast', coverPosition: 50,
  theme: 'forest', ownerId: 1, visibility: 'PRIVATE', status: 'ACTIVE', myRole: 'OWNER',
  announcement: '', memberCount: 1, postCount: 1, members: [user],
}
const post: Post = {
  id: 101, author: user, circleId: 1, circleName: circle.name, kind: 'NOTE', visibility: 'CIRCLE',
  title: '验证失败恢复', body: '需要在失败后保留错误并允许手动重试。', timeLabel: '', location: '', linkUrl: '',
  createdAt: '2026-11-27T00:00:00Z', updatedAt: '2026-11-27T00:00:00Z', revision: 1,
  images: [], reactionCount: 0, commentCount: 0, contributionCount: 0, reacted: false,
  bookmarked: false, canDelete: true, canEdit: true, canInteract: true, canPin: true,
}

async function stubApplication(page: Page) {
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, '')
    let data: unknown = []
    if (path === '/auth/config') data = { demo: false }
    else if (path === '/auth/csrf') data = { token: 'feedback-test', headerName: 'X-CSRF-TOKEN' }
    else if (path === '/auth/me') data = user
    else if (path === '/preservation/status') data = { state: 'ACTIVE' }
    else if (path === '/admin/capabilities') data = { canManage: false }
    else if (path === '/homepage/preferences') data = { favoriteCircleIds: [], circleId: null, kind: 'ALL', density: 'COMPACT' }
    else if (path === '/notifications/attention') data = { responseIds: [], occasionIds: [], announcementCount: 0 }
    else if (path === '/announcements/summary') data = { unreadCount: 0, items: [] }
    else if (path === '/announcements' || path === '/join-requests' || path.endsWith('/page'))
      data = { items: path === '/circles/page' ? [circle] : [], nextCursor: null, unreadCount: 0 }
    else if (path === '/circles') data = [circle]
    else if (path === '/circles/1') data = circle
    else if (path === '/circles/1/members/management') data = { members: [{ user, role: 'OWNER', joinedAt: post.createdAt }], pendingRequests: [], pendingCount: 0, pendingNextCursor: null }
    else if (path === '/circles/1/members') data = [{ user, role: 'OWNER', joinedAt: post.createdAt }]
    else if (path === '/posts') data = { items: [post], nextCursor: null }
    else if (path === '/posts/101') data = { post, comments: [], contributions: [] }
    else if (path.includes('security') && path.endsWith('summary')) data = { unreadCount: 0, alerts: [] }
    else if (path.includes('maintenance')) data = { enabled: false }
    await route.fulfill({ json: data })
  })
}

test.beforeEach(async ({ page }) => { await stubApplication(page) })

test('相同收藏失败归并并常驻，恢复后仅手动重试一次', async ({ page }) => {
  let writes = 0, failing = true
  await page.route('**/api/posts/101/bookmark', route => {
    writes++
    return failing ? route.fulfill({ status: 503, json: { code: 'UNAVAILABLE', message: '网络连接暂时不可用' } })
      : route.fulfill({ json: { ...post, bookmarked: true } })
  })
  await page.goto('/')
  const card = page.locator('[data-post-id="101"]')
  await card.getByRole('button', { name: '收藏记录', exact: true }).click()
  const failure = page.locator('.feedback-error')
  await expect(failure).toHaveCount(1)
  await expect(failure).toContainText('网络连接失败')
  await card.getByRole('button', { name: '收藏记录', exact: true }).click()
  await expect(failure).toHaveCount(1)
  expect(writes).toBe(2)
  await page.waitForTimeout(4500)
  await expect(failure).toBeVisible()
  expect(writes).toBe(2)
  await failure.screenshot({ path: '../runtime/feedback-validation/feedback-desktop.png' })
  failing = false
  await failure.getByRole('button', { name: '重试收藏', exact: true }).click()
  await expect(failure).toHaveCount(0)
  await expect(card.getByRole('button', { name: '已收藏，点击取消收藏' })).toBeVisible()
  expect(writes).toBe(3)
})

test('权限、不存在、冲突有不同反馈，弹窗读取失败可直接恢复', async ({ page }) => {
  await page.route('**/api/posts/101/bookmark', route => route.fulfill({ status: 403, json: { code: 'FORBIDDEN', message: '仅圈内成员可操作' } }))
  let status = 404
  await page.route('**/api/posts/101', route => status
    ? route.fulfill({ status, json: { code: status === 404 ? 'NOT_FOUND' : 'CONFLICT', message: status === 404 ? '该记录不可用' : '记录版本已变化' } })
    : route.fulfill({ json: { post, comments: [], contributions: [] } }))
  await page.goto('/')
  const card = page.locator('[data-post-id="101"]')
  await card.getByRole('button', { name: '收藏记录', exact: true }).click()
  await expect(page.locator('[data-error-category="permission"]')).toContainText('权限不足')
  await card.getByRole('button', { name: '评论，查看评论，0 条' }).click()
  const dialog = page.getByRole('dialog', { name: '小小日常' })
  await expect(dialog.getByRole('alert')).toContainText('内容不存在')
  status = 409
  await dialog.getByRole('button', { name: '重试加载记录' }).click()
  await expect(dialog.getByRole('alert')).toContainText('操作冲突')
  status = 0
  await dialog.getByRole('button', { name: '重试加载记录' }).click()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await expect(dialog).toContainText(post.body)
})

test('弹窗管理操作错误留在弹窗内，重试按钮可用，关闭清理回调', async ({ page }) => {
  let failing = true
  await page.route('**/api/circles/1/members/management', route => failing
    ? route.fulfill({ status: 500, json: { message: '读取成员失败' } })
    : route.fulfill({ json: { members: [{ user, role: 'OWNER', joinedAt: post.createdAt }], pendingRequests: [], pendingCount: 0, pendingNextCursor: null } }))
  await page.goto('/circles/1')
  await page.getByRole('button', { name: /1 位成员/ }).click()
  const dialog = page.getByRole('dialog', { name: '圈子里的我们' })
  await expect(dialog.locator('.feedback-error')).toContainText('读取成员失败')
  const retry = dialog.getByRole('button', { name: '重试加载成员' })
  await retry.focus()
  await expect(retry).toBeFocused()
  failing = false
  await retry.click()
  await expect(dialog.locator('.feedback-error')).toHaveCount(0)
  await expect(dialog).toContainText(user.displayName)
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(page.locator('.feedback-error')).toHaveCount(0)
})

test('移动端错误长文与重试按钮不溢出，离开页面后清理', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/posts/101/bookmark', route => route.fulfill({ status: 409, json: { message: '记录版本已变化，请核对最新内容。'.repeat(5) } }))
  await page.goto('/')
  await page.locator('[data-post-id="101"]').getByRole('button', { name: '收藏记录', exact: true }).click()
  await expect(page.locator('.feedback-error')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: '../runtime/feedback-validation/feedback-mobile.png' })
  await page.locator('.mobile-nav a[href="/circles"]').click()
  await expect(page.locator('.feedback-error')).toHaveCount(0)
})

test('关闭弹窗再打开后，上一轮迟到失败不会重新显示', async ({ page }) => {
  let started!: () => void, release!: () => void, calls = 0
  const requested = new Promise<void>(resolve => { started = resolve })
  const wait = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/circles/1/members/management', async route => {
    if (++calls === 1) {
      started()
      await wait
      await route.fulfill({ status: 500, json: { message: '上一轮迟到失败' } })
    } else await route.fulfill({ json: { members: [{ user, role: 'OWNER', joinedAt: post.createdAt }], pendingRequests: [], pendingCount: 0, pendingNextCursor: null } })
  })
  await page.goto('/circles/1')
  const members = page.getByRole('button', { name: /1 位成员/ })
  await members.click()
  await requested
  const dialog = page.getByRole('dialog', { name: '圈子里的我们' })
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await members.click()
  await expect(dialog).toContainText(user.displayName)
  const response = page.waitForResponse(r => r.url().endsWith('/api/circles/1/members/management') && r.status() === 500)
  release()
  await response
  // 等待事件循环处理 Axios 响应，断言发生在错误分支执行之后。
  await page.waitForTimeout(150)
  await expect(page.locator('.feedback-error')).toHaveCount(0)
  await expect(dialog).not.toContainText('上一轮迟到失败')
})

test('删除失败重试仍需确认，取消不写入并保留恢复入口', async ({ page }) => {
  let writes = 0
  await page.route('**/api/posts?**', route => route.fulfill({ json: { items: writes >= 2 ? [] : [post], nextCursor: null } }))
  await page.route('**/api/posts/101', async route => {
    if (route.request().method() !== 'DELETE') return route.fulfill({ json: { post, comments: [], contributions: [] } })
    writes++
    if (writes === 1) return route.fulfill({ status: 500, json: { message: '删除暂时失败' } })
    return route.fulfill({ json: { deletionId: 901, targetType: 'POST', targetId: post.id, undoUntil: new Date(Date.now() + 10000).toISOString() } })
  })
  await page.goto('/')
  const card = page.locator('[data-post-id="101"]')
  await card.locator('summary[aria-label="记录更多操作"]').click()
  await card.getByRole('button', { name: '删除记录', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', { name: '删除这条记录？' })
  await confirmation.getByRole('button', { name: '删除记录', exact: true }).click()
  const retry = page.getByRole('button', { name: '重试删除记录', exact: true })
  await expect(retry).toBeVisible()
  await retry.click()
  await confirmation.getByRole('button', { name: '取消', exact: true }).click()
  await expect(retry).toBeEnabled()
  expect(writes).toBe(1)
  await retry.click()
  await confirmation.getByRole('button', { name: '删除记录', exact: true }).click()
  await expect(card).toHaveCount(0)
  await expect(retry).toHaveCount(0)
  expect(writes).toBe(2)
})

test('管理写入成功后刷新失败，只重试读取成员', async ({ page }) => {
  const friend: User = { ...user, id: 2, username: 'feedback-friend', displayName: '另一位圈友' }
  let writes = 0, reads = 0
  await page.route('**/api/circles/1/members/management', route => {
    reads++
    if (reads === 2) return route.fulfill({ status: 500, json: { message: '操作已完成，但成员刷新失败' } })
    return route.fulfill({ json: { members: [
      { user, role: 'OWNER', joinedAt: post.createdAt },
      { user: friend, role: writes ? 'ADMIN' : 'MEMBER', joinedAt: post.createdAt },
    ], pendingRequests: [], pendingCount: 0, pendingNextCursor: null } })
  })
  await page.route('**/api/circles/1/members/2/role', route => {
    writes++
    return route.fulfill({ json: {} })
  })
  await page.goto('/circles/1')
  await page.getByRole('button', { name: /1 位成员/ }).click()
  const dialog = page.getByRole('dialog', { name: '圈子里的我们' })
  await dialog.getByRole('button', { name: /^普通成员/ }).click()
  await dialog.getByRole('button', { name: '任命管理员另一位圈友', exact: true }).click()
  const reasonDialog = page.getByRole('dialog', { name: '说明本次成员操作' })
  await reasonDialog.getByRole('textbox', { name: /操作原因/ }).fill('验证写入成功后的读取重试')
  await reasonDialog.getByRole('button', { name: '确认操作', exact: true }).click()
  await page.getByRole('alertdialog', { name: '任命管理员？' }).getByRole('button', { name: '任命管理员', exact: true }).click()
  const retry = dialog.getByRole('button', { name: '操作已完成，重试刷新成员', exact: true })
  await expect(retry).toBeVisible()
  expect(writes).toBe(1)
  await retry.click()
  await expect(retry).toHaveCount(0)
  await dialog.getByRole('button', { name: /^管理员/ }).click()
  await expect(dialog.getByRole('button', { name: '取消管理员另一位圈友', exact: true })).toBeVisible()
  expect(writes).toBe(1)
  expect(reads).toBe(3)
})
