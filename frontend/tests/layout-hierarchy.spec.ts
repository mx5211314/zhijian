import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import type { Circle } from '../src/types'
import { approvePending } from './helpers/join-approval'

async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response.json()
}
async function fresh(page: Page) {
  const suffix = randomUUID().slice(0, 8)
  await write(page.request, '/api/auth/register', {
    username: 'layout_' + suffix,
    password: 'LayoutTest2026!',
    confirmPassword: 'LayoutTest2026!',
    displayName: '布局验证',
  })
  const circle = await write(page.request, '/api/circles', {
    name: '一起记录生活 ' + suffix,
    description: '',
    coverKey: 'coast',
  })
  for (const kind of ['MEMORY', 'NOTE'])
    await write(page.request, '/api/posts', {
      kind,
      visibility: 'CIRCLE',
      circleId: circle.id,
      title: kind === 'MEMORY' ? '一起走过的小路' : '今天的一件小事',
      body: '海风吹过，熟悉的朋友都在身边。',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    })
  return circle as Circle
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5174')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
})

test('桌面保留一列阅读内容，侧栏最近浏览可打开，简洁首页搜索仍可用', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(page.locator('.right-rail')).toHaveCount(0)
  await fresh(page)
  await page.reload()
  await expect(page.locator('.right-rail')).toHaveCount(0)

  const post = page.locator('[data-post-id]').filter({ hasText: '今天的一件小事' }).first()
  await post.getByRole('button', { name: '评论，查看评论，0 条' }).click()
  const detail = page.getByRole('dialog', { name: '小小日常' })
  await expect(detail).toBeVisible()
  await expect(detail).toContainText('今天的一件小事')
  await detail.getByRole('button', { name: '关闭' }).click()
  await page.locator('.sidebar-recent > summary').click()
  const recent = page.locator('.sidebar-recent').getByRole('button', { name: '打开最近浏览：今天的一件小事' })
  await expect(recent).toBeVisible()
  await recent.click()
  await expect(detail).toBeVisible()
  await detail.getByRole('button', { name: '关闭' }).click()

  await page.evaluate(() =>
    localStorage.setItem(
      'between:accessibility-preferences:v1',
      JSON.stringify({ largeText: false, simpleHome: true, highContrast: false }),
    ),
  )
  await page.reload()
  await expect(page.getByRole('heading', { name: '最近，大家过得怎么样？' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '搜索结果' })).toHaveCount(0)
  const search = page.getByRole('searchbox', { name: '搜索有权限查看的记录', exact: true })
  await expect(search).toBeVisible()
  await expect(search).toHaveCount(1)
  await page.getByRole('button', { name: '记一件小事 写句话或分享照片', exact: true }).click()
  const composer = page.getByRole('dialog', { name: '记一件小事', exact: true })
  await expect(composer).toBeVisible()
  await composer.locator('.composer-options > summary').click()
  await expect(composer.getByRole('button', { name: '邀请圈友一起写', exact: true })).toBeVisible()
  await composer.getByRole('button', { name: '关闭', exact: true }).click()
  await search.fill('今天的一件小事')
  await search.press('Enter')
  await expect(page.getByRole('heading', { name: '搜索结果' })).toBeVisible()
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await expect(page.locator('.quick-composer').getByRole('button', { name: '记一件小事' })).toHaveCount(0)
  await page.getByRole('button', { name: '全部清除', exact: true }).click()
  await expect(page.getByRole('heading', { name: '最近，大家过得怎么样？' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '搜索结果' })).toHaveCount(0)
  await expect(page.locator('[data-post-id]')).toHaveCount(2)
})

test('首页首屏优先出现记录，单一搜索和两种快捷写作，四种尺寸没有横向溢出', async ({
  page,
}, testInfo) => {
  await fresh(page)
  const metrics: unknown[] = []
  async function measure(scenario: string) {
    for (const width of [320, 390, 430, 1440]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.goto('/')
      if (scenario === '安全提醒可见')
        await expect(page.getByRole('complementary', { name: '账号安全提醒' })).toBeVisible()
      else await expect(page.getByRole('complementary', { name: '账号安全提醒' })).toHaveCount(0)
      const card = page.locator('[data-post-id]').first()
      await expect(card).toBeVisible()
      await expect(page.getByLabel('搜索有权限查看的记录')).toHaveCount(1)
      const quick = page.getByRole('group', { name: '快捷发布' })
      await expect(quick.getByRole('button', { name: '记一件小事', exact: true })).toBeVisible()
      await expect(quick.getByRole('button', { name: '写一段共同回忆', exact: true })).toBeVisible()
      await expect(page.locator('.homepage-preferences')).not.toHaveAttribute('open')
      const result = await card.evaluate((element) => {
        const notice = document.querySelector('[aria-label="账号安全提醒"]')
        const noticeSpace = notice
          ? notice.getBoundingClientRect().height +
            Number.parseFloat(getComputedStyle(notice).marginBottom)
          : 0
        const sections = [...document.querySelectorAll('main > *, main > .pull-to-refresh > :not(.pull-refresh-status)')].map((node) => ({
          name: node.getAttribute('class'),
          top: node.getBoundingClientRect().top + scrollY,
          height: node.getBoundingClientRect().height,
        }))
        return {
          width: innerWidth,
          top: element.getBoundingClientRect().top + scrollY,
          noticeSpace,
          sections,
          fontSize: Number.parseFloat(
            getComputedStyle(element.querySelector('.post-text')!).fontSize,
          ),
        }
      })
      metrics.push({ scenario, ...result })
      expect.soft(result.top, scenario + ' ' + width + 'px 首条记录位置').toBeLessThanOrEqual(480)
      expect(result.fontSize).toBeGreaterThanOrEqual(14)
      await noOverflow(page)
      if (width === 390 || width === 1440)
        await page.screenshot({
          path: testInfo.outputPath('home-' + scenario + '-' + width + '.png'),
        })
    }
  }
  try {
    await measure('安全提醒可见')
    const summary = await (await page.request.get('/api/auth/security/summary')).json()
    const csrf = await (await page.request.get('/api/auth/csrf')).json()
    await expect(
      await page.request.put('/api/auth/security/events/read', {
        data: { throughId: summary.latestId },
        headers: { [csrf.headerName]: csrf.token },
      }),
    ).toBeOK()
    await measure('没有安全提醒')
  } finally {
    await testInfo.attach('homepage-layout-metrics', {
      body: JSON.stringify(metrics, null, 2),
      contentType: 'application/json',
    })
  }
  expect(
    (await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa']).analyze())
      .violations,
  ).toEqual([])
})

test('筛选关闭后保留条件名称、计数和清除，空结果能恢复全部', async ({ page }) => {
  const circle = await fresh(page)
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/')
  const search = page.getByRole('region', { name: '记录搜索与筛选' })
  const toggle = search.locator('.content-filter-toggle')
  await expect(toggle).toHaveAccessibleName('筛选')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.focus()
  await toggle.press('Enter')
  await search.getByRole('combobox', { name: '按圈子筛选', exact: true }).click()
  await page
    .getByRole('listbox', { name: '按圈子筛选', exact: true })
    .getByRole('option', { name: circle.name, exact: true })
    .click()
  await search.getByRole('combobox', { name: '按内容类型筛选', exact: true }).click()
  await page
    .getByRole('listbox', { name: '按内容类型筛选', exact: true })
    .getByRole('option', { name: '共同回忆', exact: true })
    .click()
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await toggle.focus()
  await toggle.press('Space')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle).toHaveAccessibleName('筛选，2 项条件已生效')
  await expect(search.locator('.content-search-active')).toContainText(circle.name)
  await expect(search.locator('.content-search-active')).toContainText('共同回忆')
  await search.getByLabel('搜索有权限查看的记录').fill('没有这条记录')
  await search.getByLabel('搜索有权限查看的记录').press('Enter')
  await expect(page.locator('[data-post-id]')).toHaveCount(0)
  await expect(toggle).toHaveAccessibleName('筛选，3 项条件已生效')
  await search.getByRole('button', { name: '全部清除', exact: true }).click()
  await expect(page.locator('[data-post-id]')).toHaveCount(2)
  await expect(toggle).toHaveAccessibleName('筛选')
  await toggle.click()
  await search.getByRole('combobox', { name: '按作者筛选', exact: true }).click()
  await page
    .getByRole('listbox', { name: '按作者筛选', exact: true })
    .getByRole('option', { name: '布局验证', exact: true })
    .click()
  await toggle.click()
  await expect(toggle).toHaveAccessibleName('筛选，1 项条件已生效')
  await expect(search.locator('.content-search-active')).toContainText('布局验证')
  await expect(search.locator('.content-search-active')).not.toContainText('指定作者')
  await expect(page.locator('[data-post-id]')).toHaveCount(2)
  await search.getByRole('button', { name: '全部清除', exact: true }).click()
  await expect(toggle).toHaveAccessibleName('筛选')
  await noOverflow(page)
})

test('圈子工具用键盘开合、选中标签在收起和刷新后可见，普通成员没有管理菜单', async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  const circles = (await (await page.request.get('/api/circles')).json()) as Circle[]
  const circle = circles.find((item) =>
    item.members.some((member) => member.username === 'xiaolin'),
  )!
  expect(circle).toBeTruthy()
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/circles/' + circle.id)
  await expect(page.getByRole('group', { name: '圈子主要内容' }).getByRole('button')).toHaveCount(3)
  const tools = page.locator('.circle-tools-menu'),
    summary = tools.locator('summary')
  await summary.focus()
  await summary.press('Enter')
  await expect(page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '活动', exact: true })).toBeVisible()
  for (const name of ['共同清单', '账本', '圈内投票', '纪念日', '足迹地图', '文件资料'])
    await expect(tools.getByRole('button', { name, exact: true })).toBeVisible()
  await expect(tools.getByRole('link', { name: '时间胶囊', exact: true })).toBeVisible()
  await expect(tools.getByRole('link', { name: '回忆征集', exact: true })).toHaveAttribute(
    'href',
    '/circles/' + circle.id + '/memory-calls',
  )
  await tools.getByRole('button', { name: '圈内投票', exact: true }).click()
  await expect(page).toHaveURL(/tab=polls/)
  await expect(tools).not.toHaveAttribute('open')
  await summary.focus()
  await summary.press('Space')
  await expect(tools).toHaveAttribute('open', '')
  await summary.press('Space')
  await expect(tools).not.toHaveAttribute('open')
  await expect(summary).toContainText('圈内投票')
  await noOverflow(page)
  await page.screenshot({ path: testInfo.outputPath('circle-tools-320.png') })
  await page.reload()
  await expect(summary).toContainText('圈内投票')
  const manager = page.locator('.circle-manager-menu')
  await manager.locator('summary').focus()
  await manager.locator('summary').press('Enter')
  await expect(manager.getByRole('button', { name: '编辑圈子', exact: true })).toBeVisible()
  await manager.locator('summary').press('Space')
  await expect(manager).not.toHaveAttribute('open')
  const context = await browser.newContext({ baseURL })
  try {
    await write(context.request, '/api/auth/login', {
      username: 'xiaolin',
      password: 'Between2026!',
    })
    const member = await context.newPage()
    await member.goto('/circles/' + circle.id)
    await expect(member.getByRole('group', { name: '圈子主要内容' })).toBeVisible()
    await expect(member.locator('.circle-manager-menu')).toHaveCount(0)
    await expect(member.getByRole('link', { name: /^入圈申请/ })).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('个人记录排在次级工具之前，常用收藏草稿和安全设置仍可到达', async ({ page }, testInfo) => {
  await fresh(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/profile')
  const shortcuts = page.getByRole('navigation', { name: '个人常用入口' })
  await expect(shortcuts.getByRole('link', { name: /我的收藏/ })).toHaveAttribute('href', '/saved')
  await expect(shortcuts.getByRole('link', { name: /我的草稿/ })).toHaveAttribute('href', '/drafts')
  await expect(page.locator('.stable-record-list [data-post-id]')).toHaveCount(2)
  await page.screenshot({ path: testInfo.outputPath('profile-390.png') })
  const tools = page.locator('.profile-shortcuts-details')
  expect(
    await page
      .locator('.stable-record-list')
      .evaluate((element) =>
        Boolean(
          element.compareDocumentPosition(document.querySelector('.profile-shortcuts-details')!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      ),
  ).toBe(true)
  await tools.locator('summary').focus()
  await tools.locator('summary').press('Enter')
  for (const href of ['/capsules', '/memory-books', '/data-export', '/trash'])
    await expect(tools.locator('a[href="' + href + '"]')).toBeVisible()
  await tools.locator('summary').press('Space')
  await expect(tools).not.toHaveAttribute('open')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await noOverflow(page)
  }
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '空间设置', exact: true })
  await expect(settings.getByRole('link', { name: /账号安全/ })).toBeVisible()
  await expect(settings.getByRole('link', { name: /社区安全/ })).toBeVisible()
  await expect(settings.getByRole('button', { name: '退出登录', exact: true })).toBeVisible()
})

test('记录更多操作可键盘开合，编辑删除保持原有权限与触摸尺寸', async ({ page }) => {
  await fresh(page)
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/')
  const details = page.locator('[data-post-id]').first().locator('.post-more-menu'),
    summary = details.locator('summary')
  await summary.focus()
  await summary.press('Enter')
  await expect(details.getByRole('button', { name: '编辑记录', exact: true })).toBeVisible()
  await expect(details.getByRole('button', { name: '删除记录', exact: true })).toBeVisible()
  for (const button of await details.getByRole('button').all())
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await summary.press('Space')
  await expect(details).not.toHaveAttribute('open')
  await noOverflow(page)
})

test('圈主和管理员菜单、待审数量、归档阅读与普通成员退出保持原有边界', async ({
  page,
  browser,
  baseURL,
}) => {
  const circle = await fresh(page)
  const contexts: import('@playwright/test').BrowserContext[] = []
  try {
    const accounts = []
    for (const [index, displayName] of ['布局管理员', '布局成员', '布局待审'].entries()) {
      const context = await browser.newContext({ baseURL })
      contexts.push(context)
      await write(context.request, '/api/auth/register', {
        username: 'layout_role_' + randomUUID().slice(0, 8),
        password: 'LayoutTest2026!',
        confirmPassword: 'LayoutTest2026!',
        displayName,
      })
      const me = await (await context.request.get('/api/auth/me')).json()
      const invite = await write(page.request, '/api/circles/' + circle.id + '/invites', {})
      await write(context.request, '/api/invitations/' + invite.token + '/accept', {
        message: displayName + '的入圈申请',
      })
      if (index < 2) await approvePending(page.request, context.request, circle.id)
      accounts.push({ context, id: me.id as number })
    }
    const admin = accounts[0]!,
      member = accounts[1]!,
      pending = accounts[2]!
    const csrf = await (await page.request.get('/api/auth/csrf')).json()
    await expect(
      await page.request.patch('/api/circles/' + circle.id + '/members/' + admin.id + '/role', {
        headers: { [csrf.headerName]: csrf.token },
        data: { role: 'ADMIN', reason: '核对管理员和普通成员的菜单权限' },
      }),
    ).toBeOK()
    const rows = (await (await page.request.get('/api/posts?circleId=' + circle.id)).json()).items
    expect(rows).toHaveLength(2)
    expect((await pending.context.request.get('/api/circles/' + circle.id)).status()).toBe(404)
    expect((await pending.context.request.get('/api/posts/' + rows[0].id)).status()).toBe(404)
    const adminPage = await admin.context.newPage(),
      memberPage = await member.context.newPage()
    for (const current of [page, adminPage, memberPage]) {
      await current.setViewportSize({ width: 320, height: 844 })
      await current.goto('/circles/' + circle.id)
      await expect(current.locator('[data-post-id]')).toHaveCount(2)
      await expect(
        current.getByRole('group', { name: '圈子主要内容' }).getByRole('button'),
      ).toHaveCount(3)
    }
    for (const current of [page, adminPage]) {
      const requests = current.locator('.circle-heading-actions').getByRole('link', { name: /^入圈申请/ })
      await expect(requests).toHaveAttribute('href', '/circles/' + circle.id + '/requests')
      await expect(requests.locator('.join-count')).toHaveText('1')
      const menu = current.locator('.circle-manager-menu')
      await menu.locator('summary').focus()
      await menu.locator('summary').press('Enter')
      for (const name of ['编辑圈子', '邀请朋友', '管理邀请']) {
        const action = menu.getByRole('button', { name, exact: true })
        await expect(action).toBeVisible()
        expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      await expect(menu.getByRole('button', { name: '归档', exact: true })).toHaveCount(
        current === page ? 1 : 0,
      )
      await noOverflow(current)
      await menu.getByRole('button', { name: '编辑圈子', exact: true }).focus()
      await menu.getByRole('button', { name: '编辑圈子', exact: true }).press('Enter')
      const editor = current.getByRole('dialog', { name: '编辑圈子资料', exact: true })
      await expect(editor).toBeVisible()
      await editor.getByRole('button', { name: '关闭', exact: true }).click()
    }
    await expect(memberPage.locator('.circle-manager-menu')).toHaveCount(0)
    await expect(memberPage.getByRole('link', { name: /^入圈申请/ })).toHaveCount(0)
    await expect(memberPage.getByRole('button', { name: '编辑公告', exact: true })).toHaveCount(0)
    await memberPage.getByRole('button', { name: /3 位成员/ }).click()
    const members = memberPage.getByRole('dialog', { name: '圈子里的我们', exact: true })
    await expect(members.getByRole('button', { name: '退出圈子', exact: true })).toBeVisible()
    await expect(members.getByRole('button', { name: '再邀请一位朋友', exact: true })).toHaveCount(
      0,
    )
    await members.getByRole('button', { name: '关闭', exact: true }).click()
    const archiveCsrf = await (await page.request.get('/api/auth/csrf')).json()
    await expect(
      await page.request.post('/api/circles/' + circle.id + '/archive', {
        headers: { [archiveCsrf.headerName]: archiveCsrf.token },
      }),
    ).toBeOK()
    for (const current of [page, adminPage, memberPage]) {
      await current.reload()
      await expect(
        current.getByText('这个圈子已归档，内容仍可查看，发布和邀请暂时关闭。', { exact: true }),
      ).toBeVisible()
      await expect(current.locator('[data-post-id]')).toHaveCount(2)
      await expect(current.locator('.circle-home-heading').getByRole('button', { name: '记一件小事', exact: true })).toBeDisabled()
      await expect(current.getByRole('button', { name: '邀请朋友', exact: true })).toHaveCount(0)
      await noOverflow(current)
    }
    const manager = page.locator('.circle-manager-menu')
    await manager.locator('summary').click()
    await manager.getByRole('button', { name: '恢复', exact: true }).focus()
    await manager.getByRole('button', { name: '恢复', exact: true }).press('Enter')
    await expect(page.locator('.circle-home-heading').getByRole('button', { name: '记一件小事', exact: true })).toBeEnabled()
    await memberPage.reload()
    await memberPage.getByRole('button', { name: /3 位成员/ }).click()
    await members.getByRole('button', { name: '退出圈子', exact: true }).focus()
    await members.getByRole('button', { name: '退出圈子', exact: true }).press('Enter')
    const reason = memberPage.getByRole('dialog', { name: '说明本次成员操作', exact: true })
    const submitReason = reason.getByRole('button', { name: '确认操作', exact: true })
    await expect(submitReason).toBeDisabled()
    await reason.getByRole('textbox', { name: /操作原因/ }).fill('验证退出后不再显示圈内记录')
    await submitReason.press('Enter')
    const confirmation = memberPage.getByRole('alertdialog', {
      name: '退出这个圈子？',
      exact: true,
    })
    await expect(confirmation).toContainText('验证退出后不再显示圈内记录')
    await confirmation.getByRole('button', { name: '退出圈子', exact: true }).click()
    await expect(memberPage).toHaveURL(/\/circles$/)
    expect((await member.context.request.get('/api/circles/' + circle.id)).status()).toBe(404)
    expect((await member.context.request.get('/api/posts/' + rows[0].id)).status()).toBe(404)
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
  }
})

test('站点导航保持唯一搜索与发布器，记录举报屏蔽可键盘进入原弹层', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(
    page.getByRole('searchbox', { name: '搜索有权限查看的记录', exact: true }),
  ).toHaveCount(1)
  await expect(
    page.locator('.right-rail').getByRole('button', { name: /记一下|发布|记一件/ }),
  ).toHaveCount(0)
  for (const [label, path] of [['打开私信', '/messages']])
    await expect(
      page
        .getByRole('navigation', { name: '社交入口', exact: true })
        .getByRole('link', { name: label, exact: true }),
    ).toHaveAttribute('href', path!)
  const navigation = page.getByRole('navigation', { name: '主导航', exact: true })
  await expect(navigation.getByRole('link', { name: '去发现', exact: true })).toBeVisible()
  await page.locator('.quick-composer').getByRole('button', { name: '记一件小事', exact: true }).focus()
  await page.locator('.quick-composer').getByRole('button', { name: '记一件小事', exact: true }).press('Enter')
  const composer = page.getByRole('dialog', { name: '记一件小事', exact: true })
  await expect(composer).toBeVisible()
  await composer.locator('.composer-options > summary').click()
  await expect(composer.getByRole('button', { name: '邀请圈友一起写', exact: true })).toBeVisible()
  await composer.getByRole('button', { name: '关闭', exact: true }).click()
  const posts = (await (await page.request.get('/api/posts')).json()).items
  const me = await (await page.request.get('/api/auth/me')).json()
  const other = posts.find((post: { author: { id: number } }) => post.author.id !== me.id)
  expect(other).toBeTruthy()
  const card = page.locator('[data-post-id="' + other.id + '"]'),
    menu = card.locator('.post-more-menu')
  await menu.locator('summary').focus()
  await menu.locator('summary').press('Enter')
  await expect(menu.getByRole('button', { name: '编辑记录', exact: true })).toHaveCount(0)
  const report = menu.getByRole('button', {
    name: '举报来自' + other.author.displayName + '的记录',
    exact: true,
  })
  await report.focus()
  await report.press('Enter')
  const reportModal = page.getByRole('dialog', { name: '告诉我们哪里需要留意', exact: true })
  await expect(reportModal).toBeVisible()
  await reportModal.getByRole('button', { name: '关闭', exact: true }).click()
  await menu.locator('summary').press('Enter')
  const block = menu.getByRole('button', { name: '屏蔽' + other.author.displayName, exact: true })
  await block.focus()
  await block.press('Enter')
  const blockModal = page.getByRole('alertdialog', {
    name: '屏蔽「' + other.author.displayName + '」？',
    exact: true,
  })
  await expect(blockModal).toBeVisible()
  await blockModal.getByRole('button', { name: '取消', exact: true }).click()
  await page.goto('/profile')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '空间设置', exact: true })
  await expect(settings.getByRole('link', { name: /站点管理/ })).toHaveAttribute('href', '/admin')
  await settings.getByRole('button', { name: '关闭', exact: true }).click()
  await page.setViewportSize({ width: 320, height: 844 })
  const mobile = page.getByRole('navigation', { name: '移动导航', exact: true })
  await expect(mobile.locator(':scope > a, :scope > button')).toHaveCount(5)
  await mobile.getByRole('button', { name: '记一件小事', exact: true }).focus()
  await mobile.getByRole('button', { name: '记一件小事', exact: true }).press('Enter')
  await expect(composer).toBeVisible()
  await composer.getByRole('button', { name: '关闭', exact: true }).click()
  await noOverflow(page)
})
