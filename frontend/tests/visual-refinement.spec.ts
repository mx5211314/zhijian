import { expect, test, type APIRequestContext, type Page, type Request, type Response } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

interface RouteCheck {
  route: string
  url: string
  anonymous?: boolean
}
interface Fixtures {
  circleId: number
  relationshipId: number
  sharedRelationshipId: number
  collaborationId: number
  callId: number
  gameId: number
  conversationId: number
  sharePath: string
  inviteToken: string
  authorKey: string
  helpSlug: string
}
const widths = [320, 390, 430, 1440]
let fixture: Fixtures

async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  expect(response.ok(), path + ': ' + await response.text()).toBe(true)
  return response.json()
}
async function login(request: APIRequestContext, username = 'demo') {
  return write(request, '/auth/login', { username, password: 'Between2026!' })
}

test.beforeAll(async ({ browser, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5188')
  const context = await browser.newContext({ baseURL })
  const other = await browser.newContext({ baseURL })
  try {
    const request = context.request
    expect((await (await request.get('/api/auth/config')).json()).demo).toBe(true)
    const me = await login(request)
    await login(other.request, 'xiaolin')
    const circles = await (await request.get('/api/circles')).json()
    const circleId = circles[0].id as number
    const members = await (await request.get('/api/circles/' + circleId + '/members')).json()
    const friend = members.find((member: { user: { username: string } }) =>
      member.user.username === 'xiaolin').user
    const input = {
      friendName: '一起记住的朋友', friendUserId: friend.id,
      firstMetOn: '2016-09-01', firstMetPlace: '第一次相遇的教室',
      meetingVisibility: 'PRIVATE', revision: 0,
    }
    const relationship = await write(request, '/relationship-archives', input)
    const shared = await write(other.request, '/relationship-archives', {
      ...input, friendName: '阿寻', friendUserId: me.id, meetingVisibility: 'FRIEND',
    })
    await write(other.request, '/relationship-archives/' + shared.id + '/entries', {
      kind: 'PREFERENCE', category: '旅行', title: '下次还想一起去海边',
      body: '让海风把忙碌的日子慢下来。', occurredOn: null,
      location: '', postId: null, visibility: 'FRIEND', revision: 0,
    })
    const draft = await write(request, '/drafts', {
      revision: 0, kind: 'MEMORY', visibility: 'CIRCLE', circleId,
      title: '一起去海边的那一天', body: '出发时天空刚好放晴。',
      timeLabel: '', location: '', linkUrl: '', mediaIds: [], mentionUserIds: [],
    })
    const collaboration = await write(request, '/drafts/collaboration/from/' + draft.id, {
      collaboratorIds: [friend.id],
    })
    const call = await write(request, '/circles/' + circleId + '/memory-calls', {
      title: '一起记住的夏天', prompt: '你记得那天最温柔的一刻吗？',
      deadline: new Date(Date.now() + 86400000).toISOString(), revealMode: 'SEALED',
    })
    const post = await write(request, '/posts', {
      kind: 'MEMORY', visibility: 'CIRCLE', circleId, title: '海边等到的晚霞',
      body: '穿过小路，我们在海边等到了晚霞。', occurredOn: '2026-08-16',
      timeLabel: '夏天的傍晚', location: '海边', linkUrl: '', mediaIds: [],
      mentionUserIds: [],
    })
    const game = await write(request, '/circles/' + circleId + '/memory-games', {
      kind: 'STORY_MATCH', title: '你还记得那天吗', prompt: '猜猜那天的地点。',
      revealAt: new Date(Date.now() + 86400000).toISOString(),
      items: [{ sourcePostId: post.id, clue: '等到晚霞的地方', target: '地点',
        answer: '海边', story: '一起走过的那条小路。', previewPercent: 28 }],
    })
    // 这些详情数据只写入本配置启动的独立 H2 内存库。
    const conversation = await write(request, '/messages/conversations', {
      targetUserId: friend.id, body: '隔离界面检查：周末一起去散步。', requestKey: randomUUID(),
    })
    const publicPost = await write(request, '/posts', {
      kind: 'NOTE', visibility: 'SELF', title: '散步路上遇见的小小风景',
      body: '阳光落在树叶上，普通的一天也值得记住。', timeLabel: '',
      location: '', linkUrl: '', mediaIds: [],
    })
    const publication = await write(request, '/posts/' + publicPost.id + '/publish-public', {
      revision: publicPost.revision, confirmed: true,
      includeTime: false, includeLocation: false, includeLink: false,
    })
    const csrf = await (await request.get('/api/auth/csrf')).json()
    await expect(await request.put('/api/posts/' + publicPost.id + '/discovery', {
      data: { revision: publicPost.revision, confirmed: true, tags: ['散步'] },
      headers: { [csrf.headerName]: csrf.token },
    })).toBeOK()
    const discovery = await (await request.get('/api/discovery/posts')).json()
    const author = discovery.items.find((item: { post: { title: string } }) =>
      item.post.title === publicPost.title).author
    const invite = await write(request, '/circles/' + circleId + '/invites', {})
    const help = await (await request.get('/api/help')).json()
    expect(help.length).toBeGreaterThan(0)
    fixture = {
      circleId, relationshipId: relationship.id, sharedRelationshipId: shared.id,
      collaborationId: collaboration.id, callId: call.call.id, gameId: game.game.id,
      conversationId: conversation.conversation.id, sharePath: publication.path,
      inviteToken: invite.token, authorKey: author.key, helpSlug: help[0].slug,
    }
  } finally {
    await context.close()
    await other.close()
  }
})

function routeChecks(): RouteCheck[] {
  const f = fixture
  const checks = [
    ['/data-migration', '/data-migration'], ['/preservation', '/preservation'],
    ['/relationships/shared/:id', '/relationships/shared/' + f.sharedRelationshipId],
    ['/relationships/:id?', '/relationships'],
    ['/relationships/:id?', '/relationships/' + f.relationshipId],
    ['/circles/:id/habits', '/circles/' + f.circleId + '/habits'],
    ['/help/:slug?', '/help'], ['/help/:slug?', '/help/' + f.helpSlug],
    ['/admin/help', '/admin/help'], ['/admin/operations', '/admin/operations'],
    ['/circles/:id/memory-calls/:callId?', '/circles/' + f.circleId + '/memory-calls'],
    ['/circles/:id/memory-calls/:callId?', '/circles/' + f.circleId + '/memory-calls/' + f.callId],
    ['/circles/:id/memory-games/:gameId?', '/circles/' + f.circleId + '/memory-games'],
    ['/circles/:id/memory-games/:gameId?', '/circles/' + f.circleId + '/memory-games/' + f.gameId],
    ['/feedback', '/feedback'], ['/circle-todos', '/circle-todos'],
    ['/admin/feedback', '/admin/feedback'],
    ['/circles/:id/welcome', '/circles/' + f.circleId + '/welcome'],
    ['/capsules', '/capsules'], ['/messages', '/messages'],
    ['/messages/:id', '/messages/' + f.conversationId], ['/discover', '/discover'],
    ['/discover/authors/:key', '/discover/authors/' + f.authorKey],
    ['/memory-books', '/memory-books'], ['/data-export', '/data-export'],
    ['/offline', '/offline'], ['/join-requests', '/join-requests'],
    ['/circles/:id/requests', '/circles/' + f.circleId + '/requests'], ['/admin', '/admin'],
    ['/drafts', '/drafts'], ['/draft-collaborations', '/draft-collaborations'],
    ['/draft-collaborations/:id', '/draft-collaborations/' + f.collaborationId],
    ['/security', '/security'], ['/community-safety', '/community-safety'],
    ['/', '/'], ['/circles', '/circles'], ['/circles/:id', '/circles/' + f.circleId],
    ['/memories/timeline', '/memories/timeline'], ['/memories', '/memories'],
    ['/saved', '/saved'], ['/notifications', '/notifications'], ['/profile', '/profile'],
    ['/mood-journals', '/mood-journals'], ['/trash', '/trash'],
  ].map(([route, url]) => ({ route, url }))
  const publicChecks = [
    ['/privacy', '/privacy'], ['/terms', '/terms'], ['/share/:token', f.sharePath],
    ['/register', '/register'], ['/recover/email', '/recover/email'], ['/recover', '/recover'],
    ['/login', '/login'], ['/invite/:token', '/invite/' + f.inviteToken],
    ['/:pathMatch(.*)*', '/visual-check-missing-page'],
  ].map(([route, url]) => ({ route, url, anonymous: true }))
  return [...checks, ...publicChecks]
}

async function settled(page: Page, url: string) {
  const pending = new Set<unknown>()
  const requests = (request: Request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) pending.add(request)
  }
  const finished = (request: Request) => { pending.delete(request) }
  page.on('request', requests)
  page.on('requestfinished', finished)
  page.on('requestfailed', finished)
  try {
    await page.goto(url)
    await expect(page.locator('#app')).not.toBeEmpty()
    await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
    await expect.poll(() => pending.size, { timeout: 15000 }).toBe(0)
    await page.evaluate(() => new Promise<void>(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await expect(page.locator('main').first()).toBeVisible()
  } finally {
    page.off('request', requests)
    page.off('requestfinished', finished)
    page.off('requestfailed', finished)
  }
}

async function metrics(page: Page) {
  return page.evaluate(() => {
    const viewport = document.documentElement.clientWidth
    const visible = (element: Element) => {
      const rect = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      const closedDetails = element.closest('details:not([open])')
      if (closedDetails && !closedDetails.querySelector(':scope > summary')?.contains(element)) return false
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
    }
    const offenders = [...document.querySelectorAll<HTMLElement>('main *, .topbar *, dialog[open] *')]
      .filter(element => {
        if (!visible(element)) return false
        const rect = element.getBoundingClientRect()
        if (rect.right <= viewport + 1 && rect.left >= -1) return false
        // 内部横向滚动的相册、页签与时间轴属于可访问的正常布局。
        let parent = element.parentElement
        while (parent && parent !== document.body) {
          if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(parent).overflowX))
            return false
          parent = parent.parentElement
        }
        return true
      }).slice(0, 10).map(element => ({
        tag: element.tagName, class: element.className,
        text: element.textContent?.trim().slice(0, 60),
        left: Math.round(element.getBoundingClientRect().left),
        right: Math.round(element.getBoundingClientRect().right),
      }))
    return {
      viewport, width: document.documentElement.scrollWidth,
      title: document.title,
      headings: [...document.querySelectorAll('main h1, main h2')].filter(visible)
        .map(element => element.textContent?.trim()).slice(0, 8),
      errors: [...document.querySelectorAll('main [role="alert"], main .error-text')]
        .filter(visible).map(element => element.textContent?.trim())
        .filter(text => text !== '当前没有可用恢复码。建议生成并离线备份，也可以先绑定并验证找回邮箱。'),
      offenders,
    }
  })
}

test('实际路由清单与全部详情页逐项匹配，四种宽度没有运行时错误或横向溢出', async ({ browser, baseURL }, info) => {
  test.setTimeout(300000)
  const source = await readFile(new URL('../src/router.ts', import.meta.url), 'utf8')
  const routes = [...source.matchAll(/path:\s*'([^']+)'\s*,\s*component:/g)].map(match => match[1])
  const checks = routeChecks()
  expect([...new Set(checks.map(check => check.route))].sort()).toEqual([...new Set(routes)].sort())
  const member = await browser.newContext({ baseURL })
  const anonymous = await browser.newContext({ baseURL })
  const results: unknown[] = []
  const failures: unknown[] = []
  try {
    await login(member.request)
    const memberPage = await member.newPage(), publicPage = await anonymous.newPage()
    for (const check of checks) {
      const page = check.anonymous ? publicPage : memberPage
      const errors: string[] = [], failedResponses: string[] = []
      const onError = (error: Error) => errors.push(error.message)
      const onResponse = (response: Response) => {
        if (response.status() >= 400 && new URL(response.url()).pathname.startsWith('/api/')) {
          const path = new URL(response.url()).pathname
          if (check.anonymous && response.status() === 401 && path === '/api/auth/me') return
          failedResponses.push(response.status() + ' ' + path)
        }
      }
      page.on('pageerror', onError)
      page.on('response', onResponse)
      try {
        await page.setViewportSize({ width: 1440, height: 1000 })
        await settled(page, check.url)
        for (const width of widths) {
          await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
          const result = { route: check.route, url: check.url, ...await metrics(page) }
          results.push(result)
          if (result.width > result.viewport + 1 || result.offenders.length ||
            !result.title.includes('之间') || !result.headings.length || result.errors.length)
            failures.push(result)
        }
        if (errors.length || failedResponses.length)
          failures.push({ url: check.url, errors, failedResponses })
      } catch (error) {
        failures.push({ url: check.url, error: String(error) })
      } finally {
        page.off('pageerror', onError)
        page.off('response', onResponse)
      }
    }
  } finally {
    await info.attach('route-measurements.json', { body: JSON.stringify(results, null, 2), contentType: 'application/json' })
    await info.attach('route-findings.json', { body: JSON.stringify(failures, null, 2), contentType: 'application/json' })
    await member.close()
    await anonymous.close()
  }
  expect(failures).toEqual([])
})

test('圈子十二个页签在手机与桌面显示实际内容和可到达的操作', async ({ page }, info) => {
  const tabs = ['all', 'memories', 'photos', 'activities', 'anniversaries', 'polls', 'checklists', 'ledgers', 'footprints', 'files', 'items', 'mood-journals']
  await login(page.request)
  const results: unknown[] = [], failures: unknown[] = []
  for (const tab of tabs) {
    await settled(page, '/circles/' + fixture.circleId + (tab === 'all' ? '' : '?tab=' + tab))
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      const result = { tab, ...await metrics(page) }
      results.push(result)
      if (result.width > result.viewport + 1 || result.offenders.length || result.errors.length)
        failures.push(result)
    }
  }
  await info.attach('circle-tab-measurements.json', { body: JSON.stringify(results, null, 2), contentType: 'application/json' })
  expect(failures).toEqual([])
})

test('圈子管理菜单在窄屏向内展开，大字下每个入口可触摸并可关闭', async ({ page }) => {
  await login(page.request)
  await settled(page, '/circles/' + fixture.circleId)
  for (const large of [false, true]) {
    await page.evaluate(value => {
      document.documentElement.toggleAttribute('data-accessibility-large-text', value)
    }, large)
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      const menu = page.locator('.circle-manager-menu')
      await menu.locator('summary').click()
      await expect(menu).toHaveAttribute('open', '')
      const panel = menu.locator('.circle-manager-panel')
      await expect(panel).toBeVisible()
      const result = await metrics(page)
      expect(result.offenders, JSON.stringify(result)).toEqual([])
      for (const button of await panel.getByRole('button').all()) {
        await button.scrollIntoViewIfNeeded()
        await expect(button).toBeInViewport()
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        const hitResult = await button.evaluate(element => {
          const rect = element.getBoundingClientRect()
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
          return { reachable: hit === element || element.contains(hit), button: element.textContent, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, hitTag: hit?.tagName, hitClass: hit?.className, hitText: hit?.textContent?.slice(0, 100) }
        })
        expect(hitResult.reachable, JSON.stringify({ large, width, ...hitResult })).toBe(true)
      }
      await menu.locator('summary').click()
      await expect(panel).toBeHidden()
    }
  }
})

test('分页圈子卡片保持紧凑，延迟筛选保留记录并给出更新反馈', async ({ page }) => {
  await login(page.request)
  await page.route(url => url.pathname === '/api/circles/page', async route => {
    const response = await route.fetch()
    const data = await response.json()
    const template = data.items[0]
    expect(template).toBeTruthy()
    await route.fulfill({ json: { ...data, items: [
      { ...template, id: 9981, name: '一起远行', description: '是我们就好。', memberCount: 1, postCount: 0, members: template.members.slice(0, 1) },
      { ...template, id: 9982, name: '我们几个有一个特别长的圈子名称', description: '不用很热闹，是我们就好。', memberCount: 128, postCount: 9999,
        members: Array.from({ length: 3 }, (_, id) => ({ ...template.members[0], id: id + 40, displayName: '朋友' + id })) },
    ], nextCursor: null } })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await settled(page, '/circles')
  const cards = page.locator('.circle-grid .circle-card')
  await expect(cards).toHaveCount(2)
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    const result = await metrics(page)
    expect(result.width).toBeLessThanOrEqual(result.viewport + 1)
    for (const card of await cards.all()) {
      const result = await card.evaluate(element => {
        const rect = element.getBoundingClientRect()
        const count = element.querySelector('.circle-card-count')!.getBoundingClientRect()
        const content = element.querySelector('.circle-card-content')!
        const cover = element.querySelector('.circle-card-cover')!
        return { height: rect.height, countHeight: count.height, countWidth: count.width, width: rect.width,
          contentHeight: content.getBoundingClientRect().height, coverHeight: cover.getBoundingClientRect().height,
          contentStyle: { flex: getComputedStyle(content).flex, font: getComputedStyle(content).fontSize },
          titleHeight: element.querySelector('h2')!.getBoundingClientRect().height,
          descriptionHeight: element.querySelector('p')!.getBoundingClientRect().height,
          footerHeight: element.querySelector('.circle-card-footer')!.getBoundingClientRect().height,
        }
      })
      if (width < 540) expect(result.height, JSON.stringify({ viewport: width, ...result })).toBeLessThan(300)
      expect(result.countWidth).toBeLessThan(result.width)
      expect(result.countHeight).toBeLessThan(24)
    }
  }
  await page.unrouteAll({ behavior: 'wait' })
  await page.setViewportSize({ width: 390, height: 844 })
  await settled(page, '/')
  const list = page.getByRole('region', { name: '记录列表', exact: true })
  await expect(list).toHaveAttribute('aria-busy', 'false')
  const loaded = await list.locator('[data-post-id]').count()
  expect(loaded).toBeGreaterThan(0)
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/posts?**', async route => {
    await gate
    await route.fulfill({ json: { items: [] } })
  })
  try {
    const photos = page.getByRole('button', { name: '照片', exact: true })
    await photos.scrollIntoViewIfNeeded()
    const before = (await photos.boundingBox())!.y
    const search = page.getByRole('region', { name: '记录搜索与筛选', exact: true })
    const searchHeight = (await search.boundingBox())!.height
    const scrollBefore = await page.evaluate(() => scrollY)
    await photos.click()
    await expect(list).toHaveAttribute('aria-busy', 'true')
    await expect(list.getByRole('status').filter({ hasText: '正在更新记录' })).toBeVisible()
    await expect(list.locator('[data-post-id]')).toHaveCount(loaded)
    await expect(search.locator('.content-search-active')).toContainText('有照片')
    // 生效条件在分类下方展开，不能把手指下的分类按钮推走。
    const after = (await photos.boundingBox())!.y
    const summaryGrowth = (await search.boundingBox())!.height - searchHeight
    expect(summaryGrowth).toBeGreaterThan(0)
    expect(Math.abs(after - before)).toBeLessThan(2)
    expect(Math.abs((await page.evaluate(() => scrollY)) - scrollBefore)).toBeLessThan(2)
    release()
    await expect(list).toHaveAttribute('aria-busy', 'false')
    await expect(list).toContainText('还没有照片记录')
    expect(Math.abs((await photos.boundingBox())!.y - after)).toBeLessThan(2)
  } finally {
    release()
    await page.unrouteAll({ behavior: 'wait' })
  }
})

test('无效邀请和分享显示清楚的不可用状态，手机桌面均无内容残留', async ({ page }) => {
  const token = randomUUID().replaceAll('-', '')
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  for (const kind of ['invite', 'share'] as const) {
    const path = kind === 'invite' ? '/api/invitations/' : '/api/public/posts/'
    const response = page.waitForResponse(value => new URL(value.url()).pathname === path + token)
    await settled(page, '/' + kind + '/' + token)
    const status = (await response).status()
    expect(status).toBeGreaterThanOrEqual(400)
    expect(status).toBeLessThan(500)
    if (kind === 'invite') {
      await expect(page.getByRole('alert')).toContainText(/邀请|链接/)
      await expect(page.getByRole('link', { name: '回到首页', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: '提交入圈申请', exact: true })).toHaveCount(0)
    } else {
      await expect(page.getByRole('heading', { name: '这篇分享暂时无法查看', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: '重新查看', exact: true })).toBeVisible()
      await expect(page.locator('.post-text, .post-images')).toHaveCount(0)
    }
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 })
      const result = await metrics(page)
      expect(result.width).toBeLessThanOrEqual(result.viewport + 1)
      expect(result.offenders, JSON.stringify(result)).toEqual([])
    }
  }
  expect(errors).toEqual([])
})

test('系统强制配色保留表单边界与键盘焦点，字号增大仍可操作', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await page.setViewportSize({ width: 320, height: 844 })
  await settled(page, '/login')
  const field = page.locator('input:not([type="hidden"]):not([type="checkbox"])').first()
  await field.focus()
  const style = await field.evaluate(element => {
    const value = getComputedStyle(element)
    return {
      borderStyle: value.borderTopStyle, borderWidth: parseFloat(value.borderTopWidth),
      outlineStyle: value.outlineStyle, outlineWidth: parseFloat(value.outlineWidth),
      foreground: value.color, background: value.backgroundColor,
    }
  })
  expect(style.borderStyle).toBe('solid')
  expect(style.borderWidth).toBeGreaterThanOrEqual(1)
  expect(style.outlineStyle).toBe('solid')
  expect(style.outlineWidth).toBeGreaterThanOrEqual(2)
  expect(style.foreground).not.toBe(style.background)
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 })
    const result = await metrics(page)
    expect(result.width).toBeLessThanOrEqual(result.viewport + 1)
    expect(result.offenders, JSON.stringify(result)).toEqual([])
  }
})
