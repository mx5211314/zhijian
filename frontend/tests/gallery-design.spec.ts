import { expect, test, type Page, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'

async function write(request: APIRequestContext, path: string, data: unknown, method = 'POST') {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.fetch(path, {
    method,
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  expect(
    response.ok(),
    path + ' ' + response.status() + ' ' + (response.ok() ? '' : await response.text()),
  ).toBe(true)
  return response.headers()['content-type']?.includes('json') ? response.json() : undefined
}
async function ready(page: Page, path = '/') {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
  await expect(page.locator('h1:visible').first()).toBeVisible()
}
async function noOverflow(page: Page) {
  const size = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }))
  expect(size.scroll, JSON.stringify(size)).toBeLessThanOrEqual(size.width + 1)
}

test('全宽横向导航与全部工具可达，账号菜单正确收起并归还键盘焦点', async ({ page }) => {
  await ready(page, '/profile')
  for (const width of [320, 390, 430, 768, 1000, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const nav = page.getByRole('navigation', { name: '主导航', exact: true })
    await expect(nav.locator(':scope > a')).toHaveCount(4)
    await expect(page.locator('.sidebar, .mobile-nav')).toHaveCount(0)
    for (const link of await nav.getByRole('link').all()) {
      const box = (await link.boundingBox())!
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }
    const trigger = page.locator('.gallery-account-menu > summary')
    await trigger.focus()
    await trigger.press('Enter')
    const account = page.locator('.gallery-account-panel')
    await expect(account.getByRole('link', { name: '我的空间', exact: true })).toBeVisible()
    await expect(account.getByRole('button', { name: '退出登录', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(account).toBeHidden()
    await expect(trigger).toBeFocused()
    await trigger.click()
    await page.locator('h1').click()
    await expect(account).toBeHidden()
    const more = page.getByLabel('更多功能', { exact: true })
    await more.click()
    const tools = page.locator('.app-utilities-panel')
    for (const name of [
      '我的收藏',
      '我的草稿',
      '回忆时间轴',
      '回顾与回忆册',
      '时间胶囊',
      '关系档案',
      '圈子待办中心',
      '共同回忆协作',
      '个人数据导出',
      '导入与迁移',
      '删除回收站',
      '长期保存',
      '账号安全',
      '社区安全',
      '发现公开分享',
      '反馈与帮助',
    ]) {
      const link = tools.getByRole('link', { name, exact: true })
      await link.scrollIntoViewIfNeeded()
      await expect(link).toBeInViewport()
    }
    await page.keyboard.press('Escape')
    await expect(tools).toBeHidden()
    await expect(more).toBeFocused()
    await noOverflow(page)
  }
})

test('首页照片只属于当前授权列表，范围变化立即撤下旧片段，失权不重现', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8)
  await write(page.request, '/api/auth/register', {
    username: 'gal_' + suffix,
    displayName: '画廊验收',
    password: 'GalleryCheck2026!',
    confirmPassword: 'GalleryCheck2026!',
  })
  const circle = await write(page.request, '/api/circles', {
    name: '朋友画廊' + suffix,
    description: '原有权限内的照片',
    coverKey: 'coast',
  })
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const upload = await page.request.post('/api/media', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: {
      file: {
        name: '森林照片.jpg',
        mimeType: 'image/jpeg',
        buffer: readFileSync(resolve('public/images/forest.jpg')),
      },
    },
  })
  expect(upload).toBeOK()
  const image = await upload.json()
  const photo = await write(page.request, '/api/posts', {
    kind: 'NOTE',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '授权的树影' + suffix,
    body: '只有这一圈朋友能看到。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [image.id],
  })
  const memory = await write(page.request, '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '当前文字回忆' + suffix,
    body: '这条没有图片。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await ready(page)
  const feature = page.getByRole('button', { name: '打开照片记录：' + photo.title, exact: true })
  await expect(feature).toBeVisible()
  await feature.click()
  const detail = page.getByRole('dialog', { name: '小小日常', exact: true })
  await expect(detail).toContainText(photo.body)
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  let release!: () => void
  const gate = new Promise<void>((done) => {
    release = done
  })
  await page.route('**/api/posts?*', async (route) => {
    if (new URL(route.request().url()).searchParams.get('kind') === 'MEMORY') {
      await gate
      return route.fulfill({ json: { items: [memory] } })
    }
    return route.continue()
  })
  await page
    .getByRole('group', { name: '日常记录类型', exact: true })
    .getByRole('button', { name: '共同回忆', exact: true })
    .click()
  await expect(page.locator('.home-feature-photo')).toHaveCount(0)
  release()
  await expect(page.locator('.feed-records')).toContainText(memory.title)
  await expect(page.locator('.home-feature-photo')).toHaveCount(0)
  await page.unroute('**/api/posts?*')
  await page
    .getByRole('group', { name: '日常记录类型', exact: true })
    .getByRole('button', { name: '全部', exact: true })
    .click()
  await expect(feature).toBeVisible()
  await page.route('**/api/posts?*', (route) =>
    route.fulfill({ status: 403, json: { code: 'FORBIDDEN', message: '当前圈子权限已失效' } }),
  )
  await page
    .getByRole('group', { name: '日常记录类型', exact: true })
    .getByRole('button', { name: '照片', exact: true })
    .click()
  await expect(page.locator('.home-feature-photo')).toHaveCount(0)
  await expect(page.getByRole('alert').filter({ hasText: '当前圈子权限已失效' })).toBeVisible()
  await expect(page.locator('.home-gallery')).toHaveCount(0)
})

test('记录的照片先于正文且无旧卡片，个人照片宽度与主页保持一致', async ({ page }) => {
  await ready(page)
  const post = page.locator('.gallery-post:has(.post-images)').first()
  await expect(post).toBeVisible()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const order = await post.evaluate((node) => ({
      before: !!(
        node
          .querySelector('.post-images')!
          .compareDocumentPosition(node.querySelector('.post-body')!) &
        Node.DOCUMENT_POSITION_FOLLOWING
      ),
      background: getComputedStyle(node).backgroundColor,
      border: getComputedStyle(node).borderRadius,
      titleSize: parseFloat(getComputedStyle(node.querySelector('.post-title')!).fontSize),
    }))
    expect(order.before).toBe(true)
    expect(order.background).toBe('rgba(0, 0, 0, 0)')
    expect(order.border).toBe('0px')
    expect(order.titleSize).toBeGreaterThanOrEqual(24)
    await noOverflow(page)
  }
  await ready(page, '/profile')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const cover = (await page.locator('.personal-profile-cover').boundingBox())!
    const identity = (await page.locator('.profile-identity').boundingBox())!
    const main = (await page.locator('.main-column').boundingBox())!
    expect(cover.y).toBeGreaterThanOrEqual(identity.y + identity.height - 1)
    expect(cover.height).toBeGreaterThanOrEqual(170)
    expect(Math.abs(cover.width - main.width)).toBeLessThan(1)
    await noOverflow(page)
  }
})

test('浅深主题与组合大字通过核心正文无障碍检查，私信没有发布浮钮', async ({ page }) => {
  for (const dark of [false, true]) {
    await page.addInitScript(
      (value) =>
        localStorage.setItem(
          'between:accessibility-preferences:v1',
          JSON.stringify({
            darkMode: value,
            largeText: true,
            highContrast: true,
            reducedMotion: true,
            simpleHome: false,
          }),
        ),
      dark,
    )
    for (const path of [
      '/',
      '/profile',
      '/notifications?tab=responses',
      '/messages',
      '/login',
      '/security',
    ]) {
      await page.setViewportSize({ width: 320, height: 950 })
      await ready(page, path)
      await noOverflow(page)
      const audit = await new AxeBuilder({ page })
        .include('#main-content')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
      expect(
        audit.violations.map((item) => ({
          id: item.id,
          targets: item.nodes.map((node) => node.target),
        })),
        path + ' dark=' + dark,
      ).toEqual([])
      if (path === '/messages') await expect(page.locator('.gallery-mobile-create')).toBeHidden()
    }
  }
})
