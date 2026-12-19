import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function ready(page: Page, path = '/') {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
  await expect(page.locator('h1:visible').first()).toBeVisible()
}
async function fits(page: Page) {
  const size = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }))
  expect(size.scroll, JSON.stringify(size)).toBeLessThanOrEqual(size.width + 1)
}
test.beforeEach(async ({ page }) => {
  const config = await (await page.request.get('/api/auth/config')).json()
  expect(config.demo, '仅允许在隔离的示例环境验收').toBe(true)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const response = await page.request.post('/api/auth/login', {
    data: { username: config.username, password: config.password },
    headers: { [csrf.headerName]: csrf.token },
  })
  expect(response).toBeOK()
})

test('更多是六个快捷入口，全部工具分组可搜索，320px头像入口不消失', async ({ page }) => {
  await ready(page, '/profile')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const avatar = page.locator('.gallery-account-menu .avatar')
    await expect(avatar).toBeVisible()
    const trigger = page.getByLabel('更多功能', { exact: true })
    await trigger.click()
    await expect(page.locator('.utilities-shortcuts > a')).toHaveCount(6)
    const dimensions = await page.locator('.app-utilities-panel').evaluate((el) => ({
      box: el.getBoundingClientRect().toJSON(),
      content: el.scrollHeight,
      height: el.clientHeight,
    }))
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.height + 1)
    expect(dimensions.box.height).toBeLessThan(350)
    expect(dimensions.box.left).toBeGreaterThanOrEqual(0)
    expect(dimensions.box.right).toBeLessThanOrEqual(width)
    await page.keyboard.press('Escape')
    await expect(page.locator('.app-utilities-panel')).toBeHidden()
    await expect(trigger).toBeFocused()
    await fits(page)
  }
  await page.getByLabel('更多功能', { exact: true }).click()
  await page.getByRole('link', { name: '全部工具', exact: true }).click()
  await expect(page.getByRole('heading', { name: '全部工具', exact: true })).toBeVisible()
  await expect(page.locator('.tool-directory-entry')).toHaveCount(17)
  await page.getByLabel('搜索工具').fill('备份')
  await expect(page.locator('.tool-directory-entry')).toHaveCount(4)
  await page.getByLabel('搜索工具').fill('不存在的工具')
  await expect(page.locator('.tools-empty')).toBeVisible()
  await page.getByRole('button', { name: '清空工具搜索' }).click()
  await expect(page.locator('.tool-directory-entry')).toHaveCount(17)
  await fits(page)
})

test('首页缩略图保持方形，照片和无照片状态都不会占据整屏', async ({ page }) => {
  await ready(page)
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const photos = await page
      .locator('.home-circle-thumbnail')
      .evaluateAll((elements) => elements.map((el) => el.getBoundingClientRect().toJSON()))
    expect(photos.length).toBeGreaterThan(0)
    for (const photo of photos) {
      expect(Math.abs(photo.width - photo.height)).toBeLessThanOrEqual(1)
      expect(photo.width).toBe(44)
    }
    const feature = await page.locator('.home-feature-photo').boundingBox()
    expect(feature!.height).toBeLessThanOrEqual(350)
    await fits(page)
  }
  await page.route('**/api/posts?*', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 80123,
            kind: 'NOTE',
            title: '一条文字记录',
            body: '没有照片也可以留下今天。',
            createdAt: new Date().toISOString(),
            visibility: 'SELF',
            images: [],
            author: { id: 1, username: 'demo', displayName: '阿寻', avatarColor: 'sage' },
            canEdit: false,
            likeCount: 0,
            commentCount: 0,
          },
        ],
      },
    }),
  )
  await ready(page)
  await expect(page.locator('.home-feature-empty')).toBeVisible()
  expect((await page.locator('.home-feature-empty').boundingBox())!.height).toBeLessThanOrEqual(310)
  await fits(page)
})

test('圈子目录桌面双列，手机紧凑横卡，封面不是一整屏', async ({ page }) => {
  await ready(page, '/circles')
  await expect(page.locator('.gallery-circles-directory .circle-card').first()).toBeVisible()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const cards = await page
      .locator('.gallery-circles-directory .circle-card')
      .evaluateAll((elements) =>
        elements.map((el) => ({
          box: el.getBoundingClientRect().toJSON(),
          image: el.querySelector('.circle-card-cover')!.getBoundingClientRect().toJSON(),
        })),
      )
    expect(cards.length).toBeGreaterThan(1)
    expect(cards[0]!.box.height).toBeLessThan(220)
    expect(cards[0]!.image.height).toBeLessThanOrEqual(128)
    if (width === 1440) expect(Math.abs(cards[0]!.box.top - cards[1]!.box.top)).toBeLessThan(1)
    else expect(cards[1]!.box.top).toBeGreaterThan(cards[0]!.box.bottom)
    await fits(page)
  }
})

test('个人头像与按钮同尺寸，没有旧负边距，工具展开不出现断裂边框', async ({ page }) => {
  await ready(page, '/profile')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const metrics = await page.locator('.profile-avatar-button').evaluate((el) => ({
      button: el.getBoundingClientRect().toJSON(),
      avatar: el.querySelector('.avatar')!.getBoundingClientRect().toJSON(),
      margin: getComputedStyle(el.parentElement!).marginTop,
    }))
    expect(metrics.margin).toBe('0px')
    expect(metrics.button.width).toBe(metrics.avatar.width)
    expect(metrics.button.height).toBe(metrics.avatar.height)
    expect(metrics.button.top).toBeGreaterThan(0)
    await fits(page)
  }
  const disclosure = page.locator('.profile-tools-compact')
  await disclosure.locator(':scope > summary').click()
  await expect(disclosure.getByRole('link', { name: /关系档案/ })).toBeVisible()
  const style = await disclosure.getByRole('link', { name: /关系档案/ }).evaluate((el) => ({
    left: getComputedStyle(el).borderLeftWidth,
    right: getComputedStyle(el).borderRightWidth,
  }))
  expect(style).toEqual({ left: '1px', right: '1px' })
})

test('发布弹窗紧凑，折叠行齐整，范围只有一层边框，手机与矮屏操作可达', async ({ page }) => {
  for (const [width, height] of [
    [1440, 900],
    [320, 700],
    [390, 844],
    [430, 800],
    [390, 430],
  ]) {
    await page.setViewportSize({ width: width!, height: height! })
    await ready(page)
    await page.locator('.header-create:visible, .gallery-mobile-create:visible').first().click()
    const modal = page.getByRole('dialog', { name: '记一件小事', exact: true })
    await expect(modal.getByLabel('今天有什么想留住的？')).toBeEnabled()
    const geometry = await modal.evaluate((el) => ({
      box: el.getBoundingClientRect().toJSON(),
      footer: el.querySelector('.composer-actions')!.getBoundingClientRect().toJSON(),
      control: el.querySelector('.composer-extra-trigger')!.getBoundingClientRect().toJSON(),
      photoButton: el.querySelector('.composer-upload-button')!.getBoundingClientRect().toJSON(),
      scopeBorder: getComputedStyle(el.querySelector('.composer-destination')!).borderWidth,
    }))
    expect(geometry.footer.bottom).toBeLessThanOrEqual(height! + 1)
    expect(geometry.photoButton.height).toBeLessThanOrEqual(56)
    expect(geometry.control.height).toBeLessThanOrEqual(72)
    expect(geometry.scopeBorder).toBe('0px')
    if (width === 1440) expect(geometry.box.height).toBeLessThan(760)
    await modal.locator('.composer-options > summary').click()
    await expect(modal.getByLabel('标题（可以不写）')).toBeVisible()
    await modal.getByRole('button', { name: '关闭', exact: true }).click()
    await expect(modal).toBeHidden()
    await fits(page)
  }
})

test('私信按日分组，气泡紧凑，输入和安全入口始终在视口内', async ({ page }) => {
  const existing = (await (await page.request.get('/api/messages/conversations')).json()).items
  if (!existing.length) {
    const contacts = (await (await page.request.get('/api/messages/contacts')).json()) as { id: number }[]
    expect(contacts.length).toBeGreaterThan(0)
    const csrf = await (await page.request.get('/api/auth/csrf')).json()
    const created = await page.request.post('/api/messages/conversations', {
      data: { targetUserId: contacts[0]!.id, body: '这是一条密度验收测试消息', requestKey: randomUUID() },
      headers: { [csrf.headerName]: csrf.token },
    })
    expect(created).toBeOK()
  }
  await ready(page, '/messages')
  const href = await page.locator('.conversation-row').first().getAttribute('href')
  expect(href).toBeTruthy()
  await ready(page, href!)
  await expect(page.locator('.message-line').first()).toBeAttached()
  for (const [width, height] of [
    [1440, 900],
    [320, 700],
    [390, 844],
    [430, 700],
    [1440, 600],
    [390, 430],
  ]) {
    await page.setViewportSize({ width: width!, height: height! })
    await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeInViewport()
    const data = await page.evaluate(() => ({
      form: document.querySelector('.message-composer')!.getBoundingClientRect().toJSON(),
      page: document.documentElement.scrollHeight,
      bubbles: Array.from(document.querySelectorAll('.message-bubble')).map((el) => ({
        box: el.getBoundingClientRect().toJSON(),
        time: el.querySelector('.message-time')?.textContent,
      })),
      days: document.querySelectorAll('.message-day-divider').length,
      footer: document.querySelector('.gallery-footer'),
    }))
    expect(data.form.bottom).toBeLessThanOrEqual(height! + 1)
    expect(data.footer).toBeNull()
    expect(data.days).toBeGreaterThan(0)
    expect(data.bubbles[0]!.box.height).toBeLessThan(115)
    for (const item of data.bubbles) expect(item.time).toMatch(/^\d{2}:\d{2}$/)
    await fits(page)
  }
})

test('新菜单与工具页在浅深色下没有自动可访问性违规', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await ready(page, '/tools')
  for (const dark of [false, true]) {
    if (dark) await page.getByLabel('深色模式', { exact: true }).click()
    const results = await new AxeBuilder({ page })
      .include('.tools-page')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(results.violations).toEqual([])
    await page.getByLabel('更多功能', { exact: true }).click()
    const menu = await new AxeBuilder({ page })
      .include('.app-utilities-panel')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(menu.violations).toEqual([])
    await page.keyboard.press('Escape')
  }
})

test('圈子详情页、通知中心和记录详情在四宽度与深色模式下保持紧凑和清晰层次', async ({ page }) => {
  await ready(page, '/circles')
  const circleHref = await page.locator('.gallery-circles-directory .circle-card').first().getAttribute('href')
  expect(circleHref).toBeTruthy()
  await ready(page, circleHref!)
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const metrics = await page.evaluate(() => ({
      cover: document.querySelector('.gallery-circle-page .circle-cover')!.getBoundingClientRect().toJSON(),
      heading: document.querySelector('.gallery-circle-page .circle-title-copy h1')!.getBoundingClientRect().toJSON(),
      memberChip: document.querySelector('.gallery-circle-page .circle-member-chip') !== null,
      sections: Array.from(document.querySelectorAll('[data-circle-home-section]')).map((el) =>
        el.getAttribute('data-circle-home-section'),
      ),
    }))
    expect(metrics.cover.height).toBeGreaterThanOrEqual(128)
    expect(metrics.cover.height).toBeLessThanOrEqual(200)
    expect(metrics.memberChip).toBe(true)
    expect(metrics.sections.length).toBeGreaterThanOrEqual(4)
    expect(metrics.sections).toEqual(expect.arrayContaining(['about', 'records', 'entrances']))
    expect(metrics.heading.height).toBeLessThanOrEqual(90)
    await fits(page)
  }

  await ready(page, '/notifications?tab=responses')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const tabHeights = await page
      .locator('.gallery-notifications .notification-center-tabs > button')
      .evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().height))
    expect(tabHeights.length).toBe(3)
    for (const h of tabHeights) {
      expect(h).toBeGreaterThanOrEqual(44)
      expect(h).toBeLessThanOrEqual(72)
    }
    await fits(page)
  }

  await ready(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('.gallery-post').first().getByRole('button', { name: /评论/ }).click()
  const detail = page.getByRole('dialog')
  await expect(detail.locator('#story-post-text')).toBeVisible()
  const detailColors = await detail.evaluate(() => {
    const rootStyle = getComputedStyle(document.documentElement)
    const bodyColor = getComputedStyle(document.querySelector('#story-post-text')!).color
    const bodyProbe = document.createElement('span')
    bodyProbe.style.color = rootStyle.getPropertyValue('--theme-ink')
    document.body.appendChild(bodyProbe)
    const inkColor = getComputedStyle(bodyProbe).color
    bodyProbe.remove()
    return { bodyColor, inkColor }
  })
  expect(detailColors.bodyColor).toBe(detailColors.inkColor)
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(detail).toBeHidden()

  // 核实日常卡片正文行高回归至 1.5–1.75 舒适区间，避免回退为双倍行距
  const postTypography = await page.locator('.gallery-post .post-text').first().evaluate((el) => {
    const s = getComputedStyle(el)
    return { size: parseFloat(s.fontSize), line: parseFloat(s.lineHeight) }
  })
  expect(postTypography.line / postTypography.size).toBeGreaterThanOrEqual(1.5)
  expect(postTypography.line / postTypography.size).toBeLessThanOrEqual(1.75)

  // 大图灯箱使用中性暗色画布，不再误用朱红/亮粉主题强调色
  const photoButton = page.locator('.gallery-post .post-images button').first()
  if (await photoButton.isVisible()) {
    await photoButton.click()
    const stage = page.locator('.photo-viewer-stage')
    await expect(stage).toBeVisible()
    const stageBg = await stage.evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(stageBg).toBe('rgb(22, 25, 23)')
    await page.getByRole('dialog', { name: '照片大图', exact: true }).getByRole('button', { name: '关闭', exact: true }).click()
  }

  // 深色模式下文字头像切至低亮度暗色底，不保持浅色高亮度背景
  const lightAvatarBg = await page.locator('.gallery-account-menu .avatar').evaluate((el) => getComputedStyle(el).backgroundColor)
  await page.getByLabel('深色模式', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-between-dark', '')
  const darkAvatarBg = await page.locator('.gallery-account-menu .avatar').evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(darkAvatarBg).not.toBe(lightAvatarBg)

  // 桌面端：非输入框下按 / 快速聚焦顶栏搜索框，且按 Escape 退出焦点
  await page.setViewportSize({ width: 1440, height: 900 })
  await ready(page, '/profile')
  const searchInput = page.locator('#topbar-search-form input')
  await expect(searchInput).toBeVisible()
  await page.keyboard.press('/')
  await expect(searchInput).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(searchInput).not.toBeFocused()

  // 手机端：工具页/通知页自动隐藏右下角发布浮钮，且文本输入框字号 >= 16px 防 iOS 聚焦放大
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page, '/tools')
  await expect(page.locator('.gallery-mobile-create')).toBeHidden()
  const toolInputSize = await page.getByLabel('搜索工具').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  expect(toolInputSize).toBeGreaterThanOrEqual(16)
  await ready(page, '/notifications?tab=responses')
  await expect(page.locator('.gallery-mobile-create')).toBeHidden()
  await ready(page)
  await expect(page.locator('.gallery-mobile-create')).toBeVisible()

  // 手机端长页滚动超 600px 显示回到顶部按钮，位于发布浮钮正上方不重叠，点击可顺滑回顶并自动隐藏
  await page.evaluate(() => window.scrollTo(0, 720))
  const backToTop = page.locator('.gallery-back-to-top')
  await expect(backToTop).toBeVisible()
  const overlapCheck = await page.evaluate(() => ({
    topBtn: document.querySelector('.gallery-back-to-top')!.getBoundingClientRect().toJSON(),
    fab: document.querySelector('.gallery-mobile-create')!.getBoundingClientRect().toJSON(),
  }))
  expect(overlapCheck.topBtn.bottom).toBeLessThanOrEqual(overlapCheck.fab.top - 4)
  await backToTop.click()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(4)
  await expect(backToTop).toBeHidden()
})
