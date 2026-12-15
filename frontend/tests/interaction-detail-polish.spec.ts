import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { openAccessibility } from './helpers/accessibility'

async function write(page: Page, path: string, data: unknown) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const response = await page.request.post('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  return response.json()
}

async function login(page: Page) {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page, '/auth/login', { username: 'demo', password: 'Between2026!' })
}

async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}

async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  ).toBe(true)
}

test('全站搜索框点击仅外层柔和光环，内部输入无双层方框；高对比与强制配色保留清晰轮廓', async ({
  page,
}, info) => {
  await login(page)
  await page.setViewportSize({ width: 1440, height: 900 })

  const cases = [
    { path: '/', wrapper: '.content-search .content-search-row', input: '.content-search .content-search-input input', name: 'home-search' },
    { path: '/circles', wrapper: '.topbar .search-box', input: '.topbar .search-box input', name: 'topbar-search' },
    { path: '/discover', wrapper: '.social-search', input: '.social-search input', name: 'discover-search' },
    { path: '/help', wrapper: '.help-search', input: '.help-search input', name: 'help-search' },
  ]

  for (const item of cases) {
    await ready(page, item.path)
    const input = page.locator(item.input).first()
    await expect(input).toBeVisible()
    await input.click()
    await expect(input).toBeFocused()
    const styles = await page.evaluate(
      ({ w, i }) => {
        const wEl = document.querySelector<HTMLElement>(w)!
        const iEl = document.querySelector<HTMLElement>(i)!
        const ws = getComputedStyle(wEl)
        const is = getComputedStyle(iEl)
        return {
          wrapperOutline: ws.outlineStyle,
          wrapperShadow: ws.boxShadow,
          inputOutline: is.outlineStyle,
          inputOutlineWidth: parseFloat(is.outlineWidth),
          inputBorderWidth: parseFloat(is.borderTopWidth),
          inputShadow: is.boxShadow,
        }
      },
      { w: item.wrapper, i: item.input },
    )
    expect(styles.inputOutline, item.name).toBe('none')
    expect(styles.inputOutlineWidth, item.name).toBe(0)
    expect(styles.inputBorderWidth, item.name).toBe(0)
    expect(styles.inputShadow, item.name).toBe('none')
    expect(styles.wrapperOutline, item.name).toBe('none')
    expect(styles.wrapperShadow, item.name).not.toBe('none')
    if (item.name === 'home-search') {
      await page.screenshot({ path: info.outputPath('home-1440-search-focused.png') })
      await page.locator('.content-search').screenshot({ path: info.outputPath('home-search-focused.png') })
      // 核对桌面侧栏导航与账号区不重叠、顶栏通知角标不遮挡「通知」文字
      const layout = await page.evaluate(() => {
        const nav = document.querySelector('.sidebar > nav')!.getBoundingClientRect()
        const account = document.querySelector('.sidebar-account')!.getBoundingClientRect()
        const label = document.querySelector('.topbar .notification-label')!.getBoundingClientRect()
        const count = document.querySelector('.topbar .notification-count')?.getBoundingClientRect()
        return { navBottom: nav.bottom, accountTop: account.top, labelRight: label.right, countLeft: count?.left ?? null }
      })
      expect(layout.navBottom).toBeLessThanOrEqual(layout.accountTop + 1)
      if (layout.countLeft !== null) expect(layout.labelRight).toBeLessThanOrEqual(layout.countLeft + 1)
    }
  }

  // 鼠标点击普通按钮不应残留焦点框
  await ready(page, '/')
  const filterBtn = page.locator('.content-filter-toggle')
  await filterBtn.click()
  const btnOutline = await filterBtn.evaluate((el) => getComputedStyle(el).outlineStyle)
  expect(btnOutline).toBe('none')

  // 高对比与强制配色仍保留明确聚焦轮廓
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /高对比度/ }).check()
  await page.keyboard.press('Escape')
  const hcInput = page.locator('.content-search .content-search-input input')
  await hcInput.focus()
  const hcOutline = await hcInput.evaluate((el) => ({
    style: getComputedStyle(el).outlineStyle,
    width: parseFloat(getComputedStyle(el).outlineWidth),
  }))
  expect(hcOutline.style).toBe('solid')
  expect(hcOutline.width).toBeGreaterThanOrEqual(2)
})

test('320/390/430/640/720/1440px 响应式衔接：中间宽度底栏纵向居中、720px通知直跳、无溢出', async ({
  page,
}, info) => {
  await login(page)
  for (const width of [320, 390, 430, 640, 720, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await ready(page, '/')
    await noOverflow(page)
    if (width < 768) {
      const nav = page.getByRole('navigation', { name: '移动导航', exact: true })
      await expect(nav).toBeVisible()
      for (const item of await nav.locator(':scope > a, :scope > button').all()) {
        const check = await item.evaluate((el) => {
          const s = getComputedStyle(el)
          const r = el.getBoundingClientRect()
          const icon = el.querySelector('.mobile-nav-icon')!.getBoundingClientRect()
          const label = el.querySelector('.mobile-nav-label')!.getBoundingClientRect()
          return {
            display: s.display,
            direction: s.flexDirection,
            align: s.alignItems,
            width: r.width,
            height: r.height,
            iconBottom: icon.bottom,
            labelTop: label.top,
          }
        })
        expect(check.display, String(width)).toBe('flex')
        expect(check.direction, String(width)).toBe('column')
        expect(check.align, String(width)).toBe('center')
        expect(check.width, String(width)).toBeGreaterThanOrEqual(44)
        expect(check.height, String(width)).toBeGreaterThanOrEqual(44)
        expect(check.labelTop, String(width)).toBeGreaterThanOrEqual(check.iconBottom - 2)
      }
      if (width === 640) {
        await page.screenshot({ path: info.outputPath('home-640.png') })
      }
    } else {
      // 桌面顶栏快捷「记一件小事」入口可直接打开发布弹窗
      await ready(page, '/notifications')
      await page.locator('.topbar').getByRole('button', { name: '记一件小事', exact: true }).click()
      await expect(page.getByRole('dialog', { name: '记一件小事', exact: true })).toBeVisible()
      await page.keyboard.press('Escape')
    }
  }

  // 720px 点击铃铛直接进入通知中心，避免弹出桌面浮层
  await page.setViewportSize({ width: 720, height: 844 })
  await ready(page, '/')
  await page.getByRole('button', { name: '查看通知', exact: true }).click()
  await expect(page).toHaveURL(/\/notifications\?tab=/)
})

test('手机端私信发起聊天可返回列表，卡片与圈子菜单自动收起，四图2x2且大图手机全屏', async ({
  page,
}, info) => {
  await login(page)
  // 1. 手机私信发起聊天返回闭环
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page, '/messages')
  await page.getByRole('button', { name: '发起聊天', exact: true }).click()
  const backBtn = page.getByRole('button', { name: '返回聊天列表', exact: true })
  await expect(backBtn).toBeVisible()
  expect((await backBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await noOverflow(page)
  await backBtn.click()
  await expect(page.getByRole('region', { name: '聊天列表', exact: true })).toBeVisible()

  // 2. 卡片更多菜单、圈子管理菜单、圈子工具菜单点外/Esc/点操作自动收起 + 四图 2x2 + 手机全屏看图
  const circle = await write(page, '/circles', {
    name: '细节验收-' + randomUUID().slice(0, 6),
    description: '核对菜单自动收起和四图排版',
    coverKey: 'coast',
  })
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const mediaIds: string[] = []
  const buffer = readFileSync(resolve('public/images/coast.jpg'))
  for (let i = 0; i < 4; i++) {
    const res = await page.request.post('/api/media', {
      headers: { [csrf.headerName]: csrf.token },
      multipart: { file: { name: `photo-${i}.jpg`, mimeType: 'image/jpeg', buffer } },
    })
    await expect(res).toBeOK()
    mediaIds.push((await res.json()).id)
  }
  const post = await write(page, '/posts', {
    kind: 'NOTE',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '四张照片的下午',
    body: '四图应当用 2x2 均衡网格排布。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds,
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await ready(page, '/circles/' + circle.id)

  // 四图 2x2 检查
  const grid = page.locator(`[data-post-id="${post.id}"] .post-images`)
  await expect(grid).toHaveClass(/quad/)
  const cols = await grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
  expect(cols).toBe(2)

  // 卡片更多菜单点外与 Esc 自动收起
  const postMenu = page.locator(`[data-post-id="${post.id}"] .post-more-menu`)
  await postMenu.locator('summary').click()
  await expect(postMenu).toHaveAttribute('open', '')
  await page.locator('.topbar-title').click()
  await expect(postMenu).not.toHaveAttribute('open', '')
  await postMenu.locator('summary').click()
  await page.keyboard.press('Escape')
  await expect(postMenu).not.toHaveAttribute('open', '')

  // 圈子管理菜单点击「邀请朋友」后自动收起并打开弹窗
  const managerMenu = page.locator('.circle-manager-menu')
  await managerMenu.locator('summary').click()
  await expect(managerMenu).toHaveAttribute('open', '')
  await managerMenu.getByRole('button', { name: '邀请朋友', exact: true }).click()
  await expect(managerMenu).not.toHaveAttribute('open', '')
  const invite = page.getByRole('dialog', { name: '好朋友，就差你了', exact: true })
  await expect(invite).toBeVisible()
  await expect(invite.getByRole('button', { name: '关闭', exact: true })).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(invite).not.toBeVisible()

  // 圈子工具菜单点击「共同清单」后自动收起并切页签
  const toolsMenu = page.locator('.circle-tools-menu')
  await toolsMenu.locator('summary').click()
  await expect(toolsMenu).toHaveAttribute('open', '')
  await toolsMenu.getByRole('button', { name: '共同清单', exact: true }).click()
  await expect(toolsMenu).not.toHaveAttribute('open', '')
  await expect(page).toHaveURL(/tab=checklists/)

  // 手机端看图全屏无溢出
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page, '/circles/' + circle.id)
  await page.locator(`[data-post-id="${post.id}"] .post-images button`).first().click()
  const viewer = page.getByRole('dialog', { name: '照片大图', exact: true })
  await expect(viewer).toBeVisible()
  await expect(viewer).toHaveClass(/modal-mobile-fullscreen/)
  const vBox = (await viewer.boundingBox())!
  expect(vBox.width).toBeGreaterThanOrEqual(388)
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('photo-viewer-390.png') })
  await page.keyboard.press('Escape')
})

test('第二轮用户视角体验优化：通知首屏内容、手机按需搜索、圈子布局、发布精简与登录易用标签', async ({
  page,
}, info) => {
  await login(page)

  // 1. 桌面端顶栏「记一件小事」始终展示主操作
  await page.setViewportSize({ width: 1440, height: 900 })
  await ready(page, '/')
  const headerCompose = page.locator('.topbar').getByRole('button', { name: '记一件小事', exact: true })
  await expect(headerCompose).toBeVisible()
  await expect(headerCompose).toHaveClass(/button-primary/)
  await page.screenshot({ path: info.outputPath('home-1440-polish.png') })

  // 2. 手机端（390px）通知中心：无英文眉标、首屏直接看见公告内容、铃铛角标 >=12px 且不遮死铃铛图形
  await page.route('**/api/notifications/unread', (route) =>
    route.fulfill({ json: { total: 12, categories: { announcements: 12 } } }),
  )
  await page.route('**/api/announcements?**', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 901,
            revision: 1,
            kind: 'UPDATE',
            title: '首页检索与手机排版优化已上线',
            summary: '搜索聚焦轮廓更柔和，手机端圈子主页阅读顺序更顺手。',
            body: '详细说明与体验改进记录。',
            occurredOn: '2026-12-01',
            publishedAt: '2026-12-01T08:00:00Z',
            updatedAt: '2026-12-01T08:00:00Z',
            historical: false,
            read: false,
            requiresAttention: true,
          },
          {
            id: 902,
            revision: 1,
            kind: 'NOTICE',
            title: '日常维护提示',
            summary: '周末凌晨短暂备份，不影响白天正常使用。',
            body: '预计耗时几分钟。',
            occurredOn: '2026-12-01',
            publishedAt: '2026-12-01T07:00:00Z',
            updatedAt: '2026-12-01T07:00:00Z',
            historical: false,
            read: true,
            requiresAttention: true,
          },
        ],
        nextCursor: null,
      },
    }),
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page, '/notifications')
  await expect(page.getByText('NEWS & CONNECTIONS', { exact: false })).toHaveCount(0)
  const firstAnnouncement = page.locator('[data-announcement-id]').first()
  await expect(firstAnnouncement).toBeVisible()
  expect((await firstAnnouncement.boundingBox())!.y).toBeLessThan(820)
  const bellCheck = await page.evaluate(() => {
    const trigger = document.querySelector<HTMLElement>('.topbar .notification-trigger')!
    const svg = trigger.querySelector('svg')!.getBoundingClientRect()
    const count = trigger.querySelector<HTMLElement>('.notification-count')!
    const countRect = count.getBoundingClientRect()
    return {
      fontSize: parseFloat(getComputedStyle(count).fontSize),
      svgCenterX: svg.left + svg.width / 2,
      countLeft: countRect.left,
    }
  })
  expect(bellCheck.fontSize).toBeGreaterThanOrEqual(12)
  expect(bellCheck.countLeft).toBeGreaterThanOrEqual(bellCheck.svgCenterX - 1)
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('notifications-390.png') })
  await page.unroute('**/api/notifications/unread')
  await page.unroute('**/api/announcements?**')

  // 3. 手机端圈子列表：无英文眉标、390px 与 320px 单列卡片 < 300px、非首页顶栏搜索默认收起且按需展开
  const circle = await write(page, '/circles', {
    name: '二轮体验-' + randomUUID().slice(0, 6),
    description: '核对单列卡片舒展排版与圈子主页阅读顺序。',
    coverKey: 'coast',
  })
  await write(page, '/circles/' + circle.id + '/activities', {
    title: '周六湖边散步',
    description: '下午三点集合',
    location: '湖滨公园',
    startsAt: '2027-01-16T15:00:00+08:00',
    endsAt: '2027-01-16T17:00:00+08:00',
    requestKey: randomUUID(),
  })
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await ready(page, '/circles')
    await expect(page.getByText('A PLACE FOR OUR PEOPLE', { exact: false })).toHaveCount(0)
    await expect(page.locator('.topbar .search-box')).toBeHidden()
    const toggle = page.getByRole('button', { name: '展开搜索', exact: true })
    await expect(toggle).toBeVisible()
    await toggle.click()
    const topSearchInput = page.getByRole('textbox', { name: '搜索有权限查看的记录', exact: true })
    await expect(topSearchInput).toBeVisible()
    await expect(topSearchInput).toBeFocused()
    await noOverflow(page)
    await page.getByRole('button', { name: '收起搜索', exact: true }).click()
    await expect(page.locator('.topbar .search-box')).toBeHidden()
    const cardHeights = await page
      .locator('.circle-grid .circle-card')
      .evaluateAll((cards) => cards.map((el) => el.getBoundingClientRect().height))
    expect(cardHeights.length).toBeGreaterThan(0)
    for (const h of cardHeights) expect(h).toBeLessThan(300)
    await noOverflow(page)
    if (width === 390) await page.screenshot({ path: info.outputPath('circles-390.png') })
  }

  // 4. 手机端圈子主页：返回链接不压封面、记录页签在标题上方、近期活动去掉重复「北京时间」
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page, '/circles/' + circle.id)
  await expect(page.locator('.circle-home-records > .circle-home-heading')).toBeVisible()
  await expect(page.locator('.circle-home-attention')).toContainText('周六湖边散步')
  const circleChecks = await page.evaluate(() => {
    const back = document.querySelector('.circle-back-link')!.getBoundingClientRect()
    const cover = document.querySelector('.circle-cover')!.getBoundingClientRect()
    const tabs = document.querySelector('.circle-home-records .circle-tabs')!.getBoundingClientRect()
    const heading = document.querySelector('.circle-home-records > .circle-home-heading')!.getBoundingClientRect()
    const attentionText = document.querySelector('.circle-home-attention')?.textContent ?? ''
    return {
      backBottom: back.bottom,
      coverTop: cover.top,
      tabsBottom: tabs.bottom,
      headingTop: heading.top,
      hasBeijingTime: attentionText.includes('北京时间'),
    }
  })
  expect(circleChecks.backBottom).toBeLessThanOrEqual(circleChecks.coverTop + 1)
  expect(circleChecks.tabsBottom).toBeLessThanOrEqual(circleChecks.headingTop + 1)
  expect(circleChecks.hasBeijingTime).toBe(false)
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('circle-home-390.png') })

  // 5. 手机端发布弹窗：2 个拍照/相册入口、照片计数并入相册按钮（去重）、隐藏底栏重复可见范围提示
  await page.locator('.circle-home-heading').getByRole('button', { name: '记一件小事', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '记一件小事', exact: true })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.composer-entry-points button')).toHaveCount(2)
  await expect(dialog.getByRole('button', { name: '拍照', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '相册', exact: true })).toBeVisible()
  await expect(dialog.locator('.composer-attachments button', { hasText: '添几张照片' })).toHaveCount(0)
  await expect(dialog.locator('.composer-footer-scope')).toBeHidden()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('composer-390.png') })
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()

  // 6. 手机端登录页：无英文眉标且保留可见「易用设置」文字标签
  const guest = await page.context().browser()!.newContext({ baseURL: new URL(page.url()).origin })
  try {
    const guestPage = await guest.newPage()
    await guestPage.setViewportSize({ width: 390, height: 844 })
    await ready(guestPage, '/login')
    await expect(guestPage.getByText('GOOD TO SEE YOU AGAIN', { exact: false })).toHaveCount(0)
    const accessLabel = guestPage.locator('.auth-accessibility .accessibility-settings > summary > span')
    await expect(accessLabel).toHaveText('易用设置')
    expect((await accessLabel.boundingBox())!.width).toBeGreaterThan(20)
    await noOverflow(guestPage)
    await guestPage.screenshot({ path: info.outputPath('login-390.png') })
  } finally {
    await guest.close()
  }

  // 7. 第三轮全站细节收口：发现页不重复显示顶栏搜索、草稿页无英文眉标与轻量化安装、320px 下 99+ 角标不盖死铃铛、安全页提醒改为页内定位
  await page.setViewportSize({ width: 1440, height: 900 })
  await ready(page, '/discover')
  await expect(page.locator('.topbar .search-box')).toHaveCount(0)
  await expect(page.locator('.social-search')).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page, '/drafts')
  await expect(page.getByText('STORIES IN THE MAKING', { exact: false })).toHaveCount(0)
  await expect(page.locator('.page-header-actions').getByRole('button', { name: '添加到手机桌面' })).toBeVisible()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('drafts-390.png') })

  await page.route('**/api/notifications/unread', (route) =>
    route.fulfill({ json: { total: 123, categories: { security: 123 } } }),
  )
  await page.setViewportSize({ width: 320, height: 844 })
  await ready(page, '/drafts')
  await expect(page.locator('.topbar .notification-trigger .notification-count')).toHaveText('99+')
  const badgeCheck320 = await page.evaluate(() => {
    const trigger = document.querySelector<HTMLElement>('.topbar .notification-trigger')!
    const svg = trigger.querySelector('svg')!.getBoundingClientRect()
    const count = trigger.querySelector<HTMLElement>('.notification-count')!
    const countRect = count.getBoundingClientRect()
    return {
      text: count.textContent?.trim(),
      fontSize: parseFloat(getComputedStyle(count).fontSize),
      svgCenterX: svg.left + svg.width / 2,
      countLeft: countRect.left,
    }
  })
  expect(badgeCheck320.text).toBe('99+')
  expect(badgeCheck320.fontSize).toBeGreaterThanOrEqual(12)
  expect(badgeCheck320.countLeft).toBeGreaterThanOrEqual(badgeCheck320.svgCenterX - 1)
  await noOverflow(page)
  await page.unroute('**/api/notifications/unread')

  await page.route('**/api/auth/security/summary', (route) =>
    route.fulfill({ json: { unreadCount: 2, latestId: 500, alerts: [] } }),
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page, '/security')
  await expect(page.getByText('KEEP YOUR SPACE SAFE', { exact: false })).toHaveCount(0)
  const securityNotice = page.getByRole('complementary', { name: '账号安全提醒' })
  await expect(securityNotice.getByRole('status')).toContainText('2 条账号安全提醒')
  await expect(securityNotice.getByRole('link', { name: '定位到下方记录 ↓', exact: true })).toHaveAttribute(
    'href',
    '#security-events',
  )
  await noOverflow(page)
  await page.unroute('**/api/auth/security/summary')
})
