import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import type { Circle, Draft, Post, User } from '../src/types'

let cookies: Awaited<ReturnType<APIRequestContext['storageState']>>['cookies']
let user: User, circle: Circle, original: Post
async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method]('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  return response
}
test.beforeAll(async ({ request }) => {
  expect((await (await request.get('/api/auth/config')).json()).demo).toBe(true)
  user = await (
    await write(request, 'post', '/auth/register', {
      username: 'module_' + randomUUID().slice(0, 8),
      password: 'ModuleReview2026!',
      confirmPassword: 'ModuleReview2026!',
      displayName: '逐模块检查',
    })
  ).json()
  circle = await (
    await write(request, 'post', '/circles', {
      name: '模块检查圈',
      description: '',
      coverKey: 'coast',
    })
  ).json()
  original = await (
    await write(request, 'post', '/posts', {
      kind: 'NOTE',
      visibility: 'CIRCLE',
      circleId: circle.id,
      title: '模块检查记录',
      body: '验证页面状态与重试。',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    })
  ).json()
  cookies = (await request.storageState()).cookies
})
test.beforeEach(async ({ context, page }) => {
  await context.addCookies(cookies)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  ;(page as Page & { reviewErrors: string[] }).reviewErrors = errors
})
test.afterEach(async ({ page }) => {
  expect((page as Page & { reviewErrors: string[] }).reviewErrors).toEqual([])
})
function post(id: number, extra: Partial<Post> = {}): Post {
  return {
    ...original,
    id,
    title: '记录 ' + id,
    body: '完整记录的正文，供查看和翻页。'.repeat(15),
    ...extra,
  }
}
function group(id: number) {
  return {
    id,
    count: 3,
    unreadCount: 0,
    actorCount: 1,
    actors: [user],
    latest: {
      id,
      postId: id,
      postTitle: '回应记录 ' + id,
      kind: 'COMMENT',
      actor: user,
      read: true,
      createdAt: '2026-12-10T00:00:00Z',
      body: '这条回应的正文。'.repeat(15),
    },
  }
}
function draft(id: number): Draft {
  return {
    id,
    revision: 1,
    kind: 'NOTE',
    visibility: 'SELF',
    title: '云端草稿 ' + id,
    body: '保存的文字。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    images: [],
    circleName: '私密空间',
    canPublish: true,
    createdAt: '2026-12-10T00:00:00Z',
    updatedAt: '2026-12-10T00:00:00Z',
  }
}
async function fits(page: Page, control?: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
  if (control) {
    await expect(control).toBeVisible()
    const bounds = (await control.boundingBox())!
    expect(bounds.width).toBeGreaterThanOrEqual(44)
    expect(bounds.height).toBeGreaterThanOrEqual(44)
  }
}
async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}
async function pull(page: Page) {
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await page
    .locator('.pull-to-refresh')
    .first()
    .evaluate((element) => {
      const touch = (y: number) =>
        new Touch({ identifier: 1, target: element, clientX: 100, clientY: y })
      const send = (type: string, touches: Touch[], changedTouches: Touch[]) =>
        element.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches,
            targetTouches: touches,
            changedTouches,
          }),
        )
      send('touchstart', [touch(120)], [touch(120)])
      send('touchmove', [touch(260)], [touch(260)])
      send('touchend', [], [touch(260)])
    })
}

for (const width of [320, 390, 430, 1440]) {
  test(width + 'px：首页排序续页、搜索组合清除与空收藏夹返回', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.route(/\/api\/posts(?:\?|$)/, (route) => {
      const url = new URL(route.request().url())
      if (url.searchParams.get('scope') === 'saved')
        return route.fulfill({
          json: {
            items: url.searchParams.has('folderId') ? [] : [post(700, { bookmarked: true })],
          },
        })
      if (url.searchParams.has('search') || url.searchParams.get('sort') === 'participated')
        return route.fulfill({ json: { items: [] } })
      if (url.searchParams.has('sortCursor')) return route.fulfill({ json: { items: [post(690)] } })
      return route.fulfill({
        json: {
          items: Array.from({ length: 8 }, (_, i) => post(700 - i)),
          nextSortCursor: 'sorted-page-2',
        },
      })
    })
    await page.goto('/')
    await expect(page.locator('[data-post-id]')).toHaveCount(8)
    await expect(page.getByText('暂时翻到这里，新的故事还在发生。', { exact: true })).toHaveCount(0)
    const continuation = page.getByRole('button', { name: '再往前翻翻', exact: true })
    await expect(continuation).toBeVisible()
    await continuation.scrollIntoViewIfNeeded()
    await expect(page.locator('[data-post-id]')).toHaveCount(9)
    await expect(page.getByText('暂时翻到这里，新的故事还在发生。', { exact: true })).toBeVisible()
    const search = page.getByRole('region', { name: '记录搜索与筛选' })
    await search.getByRole('button', { name: /^筛选/ }).click()
    await search.getByLabel('我参与过的共同回忆', { exact: true }).check()
    await search.getByRole('searchbox').fill('无匹配关键词')
    await search.getByRole('searchbox').press('Enter')
    await expect(
      page.getByRole('heading', { name: '没有找到匹配的记录', exact: true }),
    ).toBeVisible()
    const clear = page.getByRole('button', { name: '清除搜索', exact: true })
    await fits(page, clear)
    await clear.click()
    await expect(search.getByRole('searchbox')).toHaveValue('')
    await expect(search.getByLabel('我参与过的共同回忆', { exact: true })).not.toBeChecked()
    await expect(page.locator('[data-post-id]')).toHaveCount(8)
    await page.route('**/api/bookmark-folders', (route) =>
      route.fulfill({ json: [{ id: 901, name: '空相册收藏夹' }] }),
    )
    await page.goto('/saved')
    await choose(page, '选择收藏夹', '空相册收藏夹')
    await expect(
      page.getByRole('heading', { name: '这个收藏夹还是空的', exact: true }),
    ).toBeVisible()
    const all = page.getByRole('button', { name: '查看全部收藏', exact: true })
    await fits(page, all)
    await all.click()
    await expect(page.locator('[data-post-id]')).toHaveCount(1)
    await expect(page.getByRole('combobox', { name: '选择收藏夹', exact: true })).toContainText(
      '全部收藏',
    )
  })

  test(width + 'px：圈子刷新失败重读首页，分页失败仍续读原位置', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    let failing = false,
      failMore = true,
      renewed = false
    const cursors: (string | null)[] = []
    await page.route('**/api/circles/page**', (route) => {
      const cursor = new URL(route.request().url()).searchParams.get('cursor')
      cursors.push(cursor)
      if (failing || (cursor && failMore))
        return route.fulfill({ status: 503, json: { message: '圈子列表暂时中断' } })
      const ids = cursor
        ? [90]
        : Array.from({ length: 10 }, (_, index) => (renewed ? 120 : 110) - index)
      return route.fulfill({
        json: {
          items: ids.map((id) => ({ ...circle, id, name: '圈子 ' + id })),
          nextCursor: cursor ? null : renewed ? 'new-next' : 'old-next',
        },
      })
    })
    await page.goto('/circles')
    await expect(page.locator('[data-circle-card]')).toHaveCount(10)
    failing = true
    await pull(page)
    const retry = page.getByRole('button', { name: '重试加载圈子', exact: true })
    await expect(retry).toBeVisible()
    expect(cursors.at(-1)).toBe(null)
    renewed = true
    failing = false
    const retryStart = cursors.length
    await fits(page, retry)
    await retry.click()
    await expect(page.locator('[data-circle-card]').first()).toHaveAttribute(
      'data-circle-card',
      '120',
    )
    expect(cursors[retryStart]).toBe(null)
    await page.evaluate(() =>
      scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
    )
    await expect(retry).toBeVisible()
    expect(cursors.at(-1)).toBe('new-next')
    failMore = false
    await retry.click()
    await expect(page.locator('[data-circle-card]')).toHaveCount(11)
    expect(cursors.at(-1)).toBe('new-next')
  })

  test(width + 'px：通知刷新和续页的重试方式保持一致', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    for (const category of ['responses', 'activities']) {
      let failing = false,
        renewed = false
      const cursors: (string | null)[] = []
      const endpoint =
        category === 'responses'
          ? '**/api/notifications/groups/page**'
          : '**/api/occasion-notices/registrations**'
      await page.route(endpoint, (route) => {
        const cursor = new URL(route.request().url()).searchParams.get('cursor')
        cursors.push(cursor)
        if (failing) return route.fulfill({ status: 503, json: { message: '通知暂时中断' } })
        const ids = cursor
          ? [80]
          : Array.from({ length: 8 }, (_, index) => (renewed ? 110 : 100) - index)
        const items =
          category === 'responses'
            ? ids.map(group)
            : ids.map((id) => ({
                id,
                kind: 'REGISTRATION',
                circleId: circle.id,
                title: '报名提醒 ' + id,
                body: '活动提醒正文。'.repeat(20),
                read: true,
                createdAt: '2026-12-10T00:00:00Z',
              }))
        return route.fulfill({
          json: { items, nextCursor: cursor ? null : renewed ? 101 : 91, unreadCount: 0 },
        })
      })
      await page.goto('/notifications?tab=' + category)
      const region =
        category === 'responses'
          ? page.getByRole('region', { name: '合并回应通知', exact: true })
          : page.getByRole('region', { name: '活动报名通知', exact: true })
      const rows =
        category === 'responses'
          ? region.locator('[data-notification-group]')
          : region.locator('.notification-item')
      await expect(rows).toHaveCount(8)
      failing = true
      await region.getByRole('button', { name: '刷新通知', exact: true }).click()
      const retry = region.getByRole('button', {
        name: category === 'responses' ? '重试加载回应' : '重新加载通知',
        exact: true,
      })
      await expect(retry).toBeVisible()
      failing = false
      renewed = true
      await fits(page, retry)
      await retry.click()
      await expect(rows.first()).toContainText(
        category === 'responses' ? '回应记录 110' : '报名提醒 110',
      )
      expect(cursors.at(-1)).toBe(null)
      failing = true
      await region
        .getByRole('button', {
          name: category === 'responses' ? '加载更多回应' : '加载更多通知',
          exact: true,
        })
        .click()
      await expect(retry).toBeVisible()
      failing = false
      await retry.click()
      await expect(rows).toHaveCount(9)
      expect(cursors.at(-1)).toBe('101')
      await page.unroute(endpoint)
    }
  })

  test(width + 'px：归档圈子刷新失败重试首屏，保留分页位置再重试', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    let failing = false,
      renewed = false,
      failMore = true
    const cursors: (string | null)[] = []
    await page.route('**/api/circles/archived/page**', (route) => {
      const cursor = new URL(route.request().url()).searchParams.get('cursor')
      cursors.push(cursor)
      if (failing || (cursor && failMore))
        return route.fulfill({ status: 503, json: { message: '归档列表暂时中断' } })
      const ids = cursor
        ? [700]
        : Array.from({ length: 10 }, (_, index) => (renewed ? 900 : 800) - index)
      return route.fulfill({
        json: {
          items: ids.map((id) => ({ ...circle, id, status: 'ARCHIVED', name: '归档圈子 ' + id })),
          nextCursor: cursor ? null : renewed ? 'archived-new-next' : 'archived-old-next',
        },
      })
    })
    await page.route('**/api/circles/organization', (route) => route.fulfill({ json: [circle] }))
    await page.goto('/circles')
    await expect.poll(() => cursors.length).toBeGreaterThan(0)
    failing = true
    await page.getByRole('button', { name: '整理圈子', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '整理我的圈子', exact: true })
    await expect(dialog.locator('[data-organization-circle]')).toHaveCount(1)
    await dialog.getByRole('button', { name: '保存整理', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await page.getByRole('button', { name: /^查看已归档的圈子/ }).click()
    const retry = page
      .getByRole('alert')
      .filter({ hasText: '归档列表暂时中断' })
      .getByRole('button', { name: '重试', exact: true })
    await expect(retry).toBeVisible()
    expect(cursors.at(-1)).toBe(null)
    const retryStart = cursors.length
    failing = false
    renewed = true
    await fits(page, retry)
    await retry.click()
    await expect(page.getByRole('heading', { name: '归档圈子 900', exact: true })).toBeVisible()
    expect(cursors[retryStart]).toBe(null)
    await page.evaluate(() =>
      scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
    )
    await expect(retry).toBeVisible()
    expect(cursors.at(-1)).toBe('archived-new-next')
    failMore = false
    await retry.click()
    await expect(page.getByRole('heading', { name: '归档圈子 700', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: '归档圈子 900', exact: true })).toBeVisible()
    expect(cursors.at(-1)).toBe('archived-new-next')
    await fits(page)
  })

  test(width + 'px：回收站处理第二页后保留其余条目及继续位置', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const cursors: (string | null)[] = []
    await page.route(/\/api\/record-protection\/trash(?:\?|$)/, (route) => {
      const cursor = new URL(route.request().url()).searchParams.get('cursor')
      cursors.push(cursor)
      const ids = !cursor ? [30, 29] : cursor === '29' ? [28, 27] : [26]
      return route.fulfill({
        json: {
          items: ids.map((id) => ({
            id,
            postId: id,
            targetId: id,
            targetType: 'POST',
            title: '回收记录 ' + id,
            preview: '待恢复的正文。',
            circleName: '私密空间',
            reason: 'AUTHOR',
            deletedAt: '2026-12-10T00:00:00Z',
            purgeAfter: '2027-01-09T00:00:00Z',
            remainingSeconds: 2592000,
            canRestore: true,
            canPurge: true,
            restoreBlockedReason: '',
          })),
          nextCursor: cursor === '27' ? null : !cursor ? 29 : 27,
          serverTime: '2026-12-10T00:00:00Z',
          retentionDays: 30,
        },
      })
    })
    await page.route('**/api/record-protection/trash/POST/*/*', (route) =>
      route.fulfill({ json: {} }),
    )
    await page.goto('/trash')
    await expect(page.locator('.trash-item')).toHaveCount(2)
    await page.getByRole('button', { name: '继续查看', exact: true }).click()
    await expect(page.locator('.trash-item')).toHaveCount(4)
    const row = (id: number) =>
      page
        .locator('.trash-item')
        .filter({ has: page.getByRole('heading', { name: '回收记录 ' + id, exact: true }) })
    await row(28).getByRole('button', { name: '恢复记录', exact: true }).click()
    await page
      .getByRole('alertdialog', { name: '恢复这条记录？' })
      .getByRole('button', { name: '确认恢复', exact: true })
      .click()
    await expect(row(28)).toHaveCount(0)
    await expect(row(27)).toBeVisible()
    await row(29).getByRole('button', { name: '永久删除', exact: true }).click()
    const confirmation = page.getByRole('alertdialog', { name: '永久删除这条记录？' })
    await confirmation.getByRole('button', { name: '确认永久删除', exact: true }).click()
    await expect(row(29)).toHaveCount(0)
    await expect(row(30)).toBeVisible()
    await expect(row(27)).toBeVisible()
    expect(cursors).toEqual([null, '29'])
    const more = page.getByRole('button', { name: '继续查看', exact: true })
    await fits(page, more)
    await more.click()
    await expect(row(26)).toBeVisible()
    expect(cursors.at(-1)).toBe('27')
  })
}

test('回应明细重新展开首屏失败后，重试不漏掉新回应', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let failing = false,
    renewed = false
  const cursors: (string | null)[] = []
  await page.route('**/api/notifications/groups/page**', (route) =>
    route.fulfill({ json: { items: [group(100)], unreadCount: 0 } }),
  )
  await page.route('**/api/notifications/groups/100/items**', (route) => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor')
    cursors.push(cursor)
    if (failing) return route.fulfill({ status: 503, json: { message: '明细中断' } })
    return route.fulfill({ json: { items: [group(renewed ? 102 : 100).latest], nextCursor: 90 } })
  })
  await page.goto('/notifications?tab=responses')
  const row = page.locator('[data-notification-group="100"]')
  await row.getByRole('button', { name: '查看 3 条回应', exact: true }).click()
  await expect(row.locator('.response-detail')).toHaveAttribute('data-notification-id', '100')
  await row.getByRole('button', { name: '收起回应', exact: true }).click()
  failing = true
  await row.getByRole('button', { name: '查看 3 条回应', exact: true }).click()
  const retry = row.getByRole('button', { name: '重试加载回应', exact: true })
  await expect(retry).toBeVisible()
  failing = false
  renewed = true
  await retry.click()
  await expect(row.locator('.response-detail')).toHaveAttribute('data-notification-id', '102')
  expect(cursors.length).toBeGreaterThanOrEqual(3)
  expect(cursors.every((cursor) => cursor === null)).toBe(true)
  await fits(page, row.getByRole('button', { name: '收起回应', exact: true }))
})

test('离开草稿页后迟到详情不再打开编辑器', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/drafts', (route) => route.fulfill({ json: [draft(701)] }))
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let requested = false
  await page.route('**/api/drafts/701', async (route) => {
    requested = true
    await gate
    await route.fulfill({ json: draft(701) })
  })
  await page.goto('/drafts')
  await page
    .locator('[data-draft-id="701"]')
    .getByRole('button', { name: '继续写', exact: true })
    .click()
  await expect.poll(() => requested).toBe(true)
  await page
    .locator('a[href="/circles"]')
    .first()
    .evaluate((element: HTMLAnchorElement) => element.click())
  await expect(page).toHaveURL(/\/circles$/)
  const response = page.waitForResponse('**/api/drafts/701')
  release()
  await response
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await expect(page.locator('.composer-modal[open]')).toHaveCount(0)
  await fits(page)
})

test('草稿删除期间的旧列表不会让删除项重新出现', async ({ page }) => {
  let pendingRead = false,
    deletionStarted = false,
    deleted = false
  let releaseRead!: () => void, releaseDelete!: () => void
  const readGate = new Promise<void>((resolve) => {
    releaseRead = resolve
  })
  const deleteGate = new Promise<void>((resolve) => {
    releaseDelete = resolve
  })
  await page.route('**/api/drafts', async (route) => {
    if (deletionStarted) {
      pendingRead = true
      await readGate
    }
    await route.fulfill({ json: [draft(701), draft(702)] })
  })
  await page.route('**/api/drafts/701?revision=*', async (route) => {
    if (route.request().method() !== 'DELETE') return route.fulfill({ json: draft(701) })
    deletionStarted = true
    await deleteGate
    deleted = true
    await route.fulfill({ json: {} })
  })
  await page.goto('/drafts')
  await page.getByRole('button', { name: '删除草稿云端草稿 701', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '删除这份草稿？' })
    .getByRole('button', { name: '删除草稿', exact: true })
    .click()
  await expect.poll(() => deletionStarted).toBe(true)
  await page.evaluate(() =>
    dispatchEvent(
      new StorageEvent('storage', { key: 'between:draft-revision', newValue: 'changed' }),
    ),
  )
  await expect.poll(() => pendingRead).toBe(true)
  releaseDelete()
  await expect.poll(() => deleted).toBe(true)
  await expect(page.locator('[data-draft-id="701"]')).toHaveCount(0)
  const readResponse = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/drafts',
  )
  releaseRead()
  await readResponse
  await expect(page.locator('[data-draft-id]')).toHaveCount(1)
  await expect(page.locator('[data-draft-id="702"]')).toBeVisible()
})
