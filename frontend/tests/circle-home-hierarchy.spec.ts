import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import type { Circle, CircleActivity, Post, User } from '../src/types'

const user: User = { id: 1, username: 'circle-home-test', displayName: '圈友', bio: '', avatarColor: 'sage' }
const circle: Circle = {
  id: 1, name: '老朋友的周末', description: '把最近的生活和下一次见面，放在这里。',
  coverKey: 'coast', coverPosition: 50, theme: 'forest', ownerId: 1,
  visibility: 'PRIVATE', status: 'ACTIVE', myRole: 'OWNER', announcement: '周末见面，记得带上相机。',
  memberCount: 1, postCount: 1, pendingJoinCount: 2, members: [user],
}
const post: Post = {
  id: 101, author: user, circleId: 1, circleName: circle.name, kind: 'NOTE', visibility: 'CIRCLE',
  title: '最近一次散步', body: '走了很久的小路，又留下一个值得记住的下午。',
  timeLabel: '', location: '', linkUrl: '', createdAt: '2026-11-27T00:00:00Z', updatedAt: '2026-11-27T00:00:00Z', revision: 1,
  images: [], reactionCount: 0, commentCount: 0, contributionCount: 0,
  reacted: false, bookmarked: false, canDelete: true, canEdit: true, canInteract: true, canPin: true,
}
function activity(id: number): CircleActivity {
  return { id, circleId: 1, creator: user, title: '周末一起散步 ' + id,
    description: '一起走走', startsAt: '2027-01-10T10:00:00Z', endsAt: '2027-01-10T12:00:00Z', location: '河边',
    status: 'PLANNED', phase: 'UPCOMING', revision: 0, cancelReason: '', myResponse: null,
    goingCount: 0, tentativeCount: 0, declinedCount: 0, canEdit: true, canCancel: true,
    canComplete: false, canRespond: true, canWriteMemory: false }
}
async function stub(page: Page, options: { role?: Circle['myRole']; empty?: boolean; archived?: boolean; paged?: boolean } = {}) {
  const group = { ...circle, myRole: options.role ?? 'OWNER',
    announcement: options.empty ? '' : circle.announcement,
    pendingJoinCount: options.empty ? 0 : 2,
    status: options.archived ? 'ARCHIVED' : 'ACTIVE' } satisfies Circle
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^\/api/, '')
    let data: unknown = []
    if (path === '/auth/config') data = { demo: false }
    else if (path === '/auth/csrf') data = { token: 'circle-home', headerName: 'X-CSRF-TOKEN' }
    else if (path === '/auth/me') data = user
    else if (path === '/admin/capabilities') data = { canManage: false }
    else if (path === '/homepage/preferences') data = { favoriteCircleIds: [], circleId: null, kind: 'ALL', density: 'COMPACT' }
    else if (path === '/notifications/attention') data = { responseIds: [], occasionIds: [], announcementCount: 0 }
    else if (path === '/notifications/unread') data = { total: 0, categories: { items: 0, capsules: 0, occasions: 0, requests: 0, announcements: 0, comments: 0, mentions: 0, contributions: 0, activities: 0, security: 0, responses: 0 } }
    else if (path === '/announcements/summary') data = { unreadCount: 0, items: [] }
    else if (path === '/circles') data = [group]
    else if (path === '/circles/1') data = group
    else if (path === '/circles/1/members') data = [{ user, role: group.myRole, joinedAt: post.createdAt }]
    else if (path === '/circles/1/members/management') data = { members: [{ user, role: group.myRole, joinedAt: post.createdAt }], pendingRequests: [], pendingCount: 0, pendingNextCursor: null }
    else if (path === '/circles/1/activities') data = { items: options.empty ? [] : [1, 2, 3, 4].map(activity), nextCursor: 'next', now: post.createdAt }
    else if (path === '/circles/1/photos') data = { items: [], nextCursor: null }
    else if (path === '/posts') data = { items: options.empty ? [] : [{ ...post, id: url.searchParams.has('cursor') ? 100 : 101 }], nextCursor: options.paged && !url.searchParams.has('cursor') ? 101 : null }
    else if (path === '/announcements' || path === '/join-requests' || path.endsWith('/page'))
      data = { items: path === '/circles/page' ? [group] : [], nextCursor: null, unreadCount: 0 }
    else if (path.includes('security') && path.endsWith('summary')) data = { unreadCount: 0, alerts: [] }
    else if (path.includes('maintenance')) data = { enabled: false }
    await route.fulfill({ json: data })
  })
  return group
}

test('桌面与窄屏固定五层顺序，近期活动最多三项，入口可用且无横向溢出', async ({ page }, info) => {
  await stub(page)
  await page.goto('/circles/1', { waitUntil: 'domcontentloaded' })
  const sections = page.locator('[data-circle-home-section]')
  await expect(sections).toHaveCount(5)
  await expect(page.getByRole('list', { name: '近期活动' }).locator('li')).toHaveCount(3)
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    const metrics = await sections.evaluateAll(nodes => nodes.map(node => ({ name: node.getAttribute('data-circle-home-section'), top: node.getBoundingClientRect().top + scrollY, bottom: node.getBoundingClientRect().bottom + scrollY })))
    expect(metrics.map(item => item.name)).toEqual(['about', 'announcement', 'attention', 'records', 'entrances'])
    for (let index = 1; index < metrics.length; index++) expect(metrics[index]!.top).toBeGreaterThanOrEqual(metrics[index - 1]!.bottom)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const requests = page.getByRole('region', { name: '待处理申请与活动' }).getByRole('link', { name: /^入圈申请/ })
    await expect(requests).toContainText('2')
    await expect(requests).toHaveAttribute('href', '/circles/1/requests')
    for (const target of [requests, page.getByRole('button', { name: /1 位朋友/ }), page.getByRole('region', { name: '相册和成员入口' }).getByRole('link', { name: /圈子相册/ })])
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    if (width === 390 || width === 1440) {
      await page.evaluate(() => scrollTo(0, 0))
      await page.screenshot({ path: info.outputPath('circle-home-' + width + '.png'), fullPage: true })
    }
  }
  const entrances = page.getByRole('region', { name: '相册和成员入口' })
  await expect(entrances.getByRole('link', { name: /新人欢迎页/ })).toHaveAttribute('href', '/circles/1/welcome')
  await entrances.getByRole('button', { name: /1 位朋友/ }).click()
  await expect(page.getByRole('dialog', { name: '圈子里的我们' })).toBeVisible()
  await page.keyboard.press('Escape')
  await entrances.getByRole('link', { name: /圈子相册/ }).click()
  await expect(page).toHaveURL(/tab=photos/)
  await expect(page.getByRole('region', { name: '待处理申请与活动' })).toHaveCount(0)
})

for (const role of ['MEMBER', 'ADMIN'] as const) test(role + ' 空态保持顺序，申请与编辑入口按角色显示', async ({ page }) => {
  await stub(page, { role, empty: true })
  await page.goto('/circles/1', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-circle-home-section]')).toHaveCount(5)
  await expect(page.getByRole('region', { name: '圈内公告' })).toContainText('这个圈子还没有公告')
  const attention = page.getByRole('region', { name: '待处理申请与活动' })
  await expect(attention).toContainText('近期还没有活动')
  await expect(attention.getByRole('link', { name: /^入圈申请/ })).toHaveCount(role === 'ADMIN' ? 1 : 0)
  await expect(page.getByRole('button', { name: '编辑公告', exact: true })).toHaveCount(role === 'ADMIN' ? 1 : 0)
  if (role === 'ADMIN') await expect(attention).toContainText('暂无待处理申请')
  await expect(page.getByRole('heading', { name: '这本故事，还没开始写' })).toBeVisible()
  expect((await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([])
})

test('活动失败只影响摘要，重试恢复，记录翻页由用户触发', async ({ page }) => {
  await stub(page, { paged: true })
  let failing = true
  await page.route('**/api/circles/1/activities?*', route => failing
    ? route.fulfill({ status: 503, json: { message: '近期活动暂时不可用' } })
    : route.fulfill({ json: { items: [activity(1)], nextCursor: null, now: post.createdAt } }))
  let nextPages = 0
  page.on('request', request => { const url = new URL(request.url()); if (url.pathname === '/api/posts' && url.searchParams.has('cursor')) nextPages++ })
  await page.goto('/circles/1', { waitUntil: 'domcontentloaded' })
  const attention = page.getByRole('region', { name: '待处理申请与活动' })
  await expect(attention.getByRole('alert')).toBeVisible()
  await expect(page.locator('[data-post-id="101"]')).toBeVisible()
  const entrances = page.getByRole('region', { name: '相册和成员入口' })
  await entrances.scrollIntoViewIfNeeded()
  expect(nextPages).toBe(0)
  await page.getByRole('button', { name: '再往前翻翻', exact: true }).click()
  await expect(page.locator('[data-post-id="100"]')).toBeVisible()
  expect(nextPages).toBe(1)
  failing = false
  await attention.getByRole('button', { name: '重试加载近期活动' }).click()
  await expect(attention.getByRole('alert')).toHaveCount(0)
  await expect(attention.getByRole('list', { name: '近期活动' }).locator('li')).toHaveCount(1)
})

test('归档保留公告与入口，发布禁用；活动权限变化清空圈子且不循环重试', async ({ page }) => {
  await stub(page, { archived: true })
  let forbidden = false, requests = 0
  await page.route('**/api/circles/1/activities?*', route => {
    requests++
    return forbidden ? route.fulfill({ status: 403, json: { message: '仅圈内成员可见' } })
      : route.fulfill({ status: 503, json: { message: '活动暂时不可用' } })
  })
  await page.goto('/circles/1', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('button', { name: '记一下', exact: true })).toBeDisabled()
  await expect(page.getByRole('region', { name: '圈内公告' })).toBeVisible()
  const retry = page.getByRole('button', { name: '重试加载近期活动' })
  await expect(retry).toBeVisible()
  const failedReads = requests
  forbidden = true
  await retry.click()
  await expect(page.getByRole('region', { name: '圈子封面和简介' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '重试加载圈子' })).toBeVisible()
  expect(requests).toBe(failedReads + 1)
})

test('排序使用独立游标时仍可手动继续翻页', async ({ page }) => {
  await stub(page)
  const pages: { sort: string | null; cursor: string | null }[] = []
  await page.route('**/api/posts?*', route => {
    const params = new URL(route.request().url()).searchParams
    const sorted = params.get('sort') === 'recentInteraction'
    const more = params.get('sortCursor') === 'sorted-page-2'
    pages.push({ sort: params.get('sort'), cursor: params.get('sortCursor') })
    return route.fulfill({ json: {
      items: [{ ...post, id: more ? 100 : 101 }], nextCursor: null,
      nextSortCursor: sorted && !more ? 'sorted-page-2' : null,
    } })
  })
  await page.goto('/circles/1', { waitUntil: 'domcontentloaded' })
  await page.getByRole('combobox', { name: '记录排序' }).click()
  await page.getByRole('option', { name: /最近互动/ }).click()
  const more = page.getByRole('button', { name: '再往前翻翻', exact: true })
  await expect(more).toBeVisible()
  expect(pages.filter(item => item.cursor)).toHaveLength(0)
  await more.click()
  await expect(page.locator('[data-post-id="100"]')).toBeVisible()
  await expect(page.locator('[data-post-id="101"]')).toBeVisible()
  expect(pages.at(-1)).toEqual({ sort: 'recentInteraction', cursor: 'sorted-page-2' })
  await expect(more).toHaveCount(0)
})

async function write(request: APIRequestContext, method: 'post' | 'patch', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  const body = await response.text()
  return body ? JSON.parse(body) : undefined
}

test('真实接口完成公告保存、待审申请、活动详情和相册成员导航', async ({ page, browser, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5187')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, 'post', '/api/auth/login', { username: 'demo', password: 'Between2026!' })
  const group = await write(page.request, 'post', '/api/circles', { name: '首页层级验收 ' + randomUUID().slice(0, 8), description: '仅供本机独立内存库验证', coverKey: 'coast' })
  const item = await write(page.request, 'post', '/api/circles/' + group.id + '/activities', { title: '首页直达的周末活动', description: '一起散步', location: '河边', startsAt: '2027-01-10T18:00:00+08:00', endsAt: '2027-01-10T20:00:00+08:00', requestKey: randomUUID() })
  const invitation = await write(page.request, 'post', '/api/circles/' + group.id + '/invites')
  const friend = await browser.newContext({ baseURL })
  try {
    await write(friend.request, 'post', '/api/auth/login', { username: 'xiaolin', password: 'Between2026!' })
    await write(friend.request, 'post', '/api/invitations/' + invitation.token + '/accept', { message: '首页待办验证' })
    await page.goto('/circles/' + group.id, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '编辑公告', exact: true }).click()
    await page.getByLabel('圈内公告内容').fill('本周见面，记得带相机。')
    await page.getByRole('button', { name: '保存公告', exact: true }).click()
    await expect(page.getByRole('region', { name: '圈内公告' })).toContainText('本周见面，记得带相机。')
    const attention = page.getByRole('region', { name: '待处理申请与活动' })
    await expect(attention.getByRole('link', { name: /^入圈申请/ })).toContainText('1')
    const activityLink = attention.getByRole('link', { name: /首页直达的周末活动/ })
    await expect(activityLink).toHaveAttribute('href', '/circles/' + group.id + '?tab=activities&activity=' + item.id)
    await activityLink.click()
    await expect(page.getByRole('dialog', { name: '这次见面', exact: true })).toContainText('首页直达的周末活动')
    await page.keyboard.press('Escape')
    await page.goto('/circles/' + group.id, { waitUntil: 'domcontentloaded' })
    await page.getByRole('region', { name: '相册和成员入口' }).getByRole('button', { name: /1 位朋友/ }).click()
    await expect(page.getByRole('dialog', { name: '圈子里的我们' })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('region', { name: '待处理申请与活动' }).getByRole('link', { name: /^入圈申请/ }).click()
    await expect(page).toHaveURL('/circles/' + group.id + '/requests')
    await expect(page.getByText('首页待办验证', { exact: true })).toBeVisible()
  } finally { await friend.close() }
})
