import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { openAccessibility } from './helpers/accessibility'

let cookies: Awaited<ReturnType<BrowserContext['cookies']>>
let circleId: number
async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  return response.json()
}
async function ready(page: Page, query = '') {
  await page.goto('/circles/' + circleId + query)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
  await expect(page.locator('.circle-tools-menu')).toBeVisible()
}
async function fits(page: Page) {
  const dimensions = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth,
    overflowing: [...document.querySelectorAll('#app *')].filter(node => { const r = node.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 }).slice(0, 12).map(node => ({ tag: node.tagName, cls: String(node.className), width: node.getBoundingClientRect().width, right: node.getBoundingClientRect().right })) }))
  expect(dimensions.scroll, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.width + 1)
}
test.beforeAll(async ({ request, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5217')
  expect((await (await request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(request, '/auth/register', {
    username: 'tools_' + randomUUID().slice(0, 8),
    password: 'Between2026!',
    confirmPassword: 'Between2026!',
    displayName: '林间',
    invitation: '',
  })
  circleId = (
    await write(request, '/circles', {
      name: '一起留住好时光',
      description: '把故事留住，把想做的事一起完成。',
      coverKey: 'forest',
    })
  ).id
  cookies = (await request.storageState()).cookies
})
test.beforeEach(async ({ context }) => {
  await context.addCookies(cookies)
})

for (const width of [320, 390, 430, 1440]) {
  test(`${width}px：工具展开有清楚边界，13 项入口完整且独立可点击`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 })
    await ready(page)
    const menu = page.locator('.circle-tools-menu')
    await menu.locator('summary').click()
    await expect(menu).toHaveAttribute('open', '')
    const panel = page.getByRole('region', { name: '圈子工具列表', exact: true })
    await expect(panel).toBeVisible()
    await expect(menu.locator('.circle-tool-group-title')).toHaveText([
      '回忆与陪伴',
      '一起办事',
      '资料与足迹',
    ])
    const entries = menu.locator('.circle-tool-entry')
    await expect(entries).toHaveCount(13)
    const regions = await entries.evaluateAll((nodes) =>
      nodes.map((node) => {
        const r = node.getBoundingClientRect(),
          css = getComputedStyle(node)
        return {
          name: node.querySelector('.circle-tool-name')?.textContent,
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          border: css.borderTopWidth,
          background: css.backgroundColor,
        }
      }),
    )
    for (let i = 0; i < regions.length; i++) {
      const a = regions[i]!
      expect(a.height).toBeGreaterThanOrEqual(44)
      expect(a.width).toBeGreaterThanOrEqual(44)
      expect(a.border).toBe('1px')
      expect(a.background).not.toBe('rgba(0, 0, 0, 0)')
      expect(a.x).toBeGreaterThanOrEqual(0)
      expect(a.x + a.width).toBeLessThanOrEqual(width + 1)
      for (const b of regions.slice(i + 1)) {
        expect(
          a.x + a.width <= b.x + 1 ||
            b.x + b.width <= a.x + 1 ||
            a.y + a.height <= b.y + 1 ||
            b.y + b.height <= a.y + 1,
        ).toBe(true)
      }
    }
    for (const entry of await entries.all()) {
      await entry.scrollIntoViewIfNeeded()
      expect(
        await entry.evaluate((node) => {
          const r = node.getBoundingClientRect()
          return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        }),
      ).toBe(true)
    }
    await fits(page)
    await info.attach('工具点击范围', {
      body: JSON.stringify(regions),
      contentType: 'application/json',
    })
    if (width === 390 || width === 1440) {
      await page.evaluate(() => scrollTo(0, 0))
      const crop = await menu.boundingBox()
      await info.attach('面板截图位置', {
        body: JSON.stringify(crop),
        contentType: 'application/json',
      })
      await page.screenshot({ path: info.outputPath('tools-page.png'), fullPage: true })
    }
    if (width === 1440)
      expect(
        (await new AxeBuilder({ page }).include('.circle-tools-menu').analyze()).violations,
      ).toEqual([])
    const checklist = menu.getByRole('button', { name: '共同清单', exact: true })
    await checklist.click()
    await expect(page).toHaveURL(/tab=checklists/)
    await expect(page.getByRole('region', { name: '圈子共同清单', exact: true })).toBeVisible()
    await expect(menu).not.toHaveAttribute('open')
    await expect(menu.locator('summary')).toBeFocused()
    await expect(menu.locator('.circle-tool-current')).toHaveText('共同清单')
    await page.reload()
    await expect(menu.locator('.circle-tool-current')).toHaveText('共同清单')
    await expect(menu).not.toHaveAttribute('open')
    await menu.locator('summary').click()
    await expect(checklist).toHaveAttribute('aria-pressed', 'true')
    await expect(checklist).toHaveClass(/selected/)
    await fits(page)
  })
}

test('键盘开合、焦点归还、点外收起和深链接导航保持可用', async ({ page }) => {
  await ready(page)
  const menu = page.locator('.circle-tools-menu'),
    summary = menu.locator('summary')
  await summary.focus()
  await summary.press('Enter')
  await expect(menu).toHaveAttribute('open')
  await page.keyboard.press('Tab')
  await expect(menu.getByRole('button', { name: '共同回忆', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).not.toHaveAttribute('open')
  await expect(summary).toBeFocused()
  await summary.press('Space')
  await expect(menu).toHaveAttribute('open')
  for (const [label, path] of [
    ['共同习惯', '/circles/' + circleId + '/habits'],
    ['时间胶囊', '/capsules?circle=' + circleId],
    ['回忆征集', '/circles/' + circleId + '/memory-calls'],
    ['回忆小游戏', '/circles/' + circleId + '/memory-games'],
  ])
    await expect(menu.getByRole('link', { name: label!, exact: true })).toHaveAttribute(
      'href',
      path!,
    )
  await page.getByRole('heading', { level: 1, name: '一起留住好时光' }).click()
  await expect(menu).not.toHaveAttribute('open')
  await summary.click()
  await menu.getByRole('link', { name: '共同习惯', exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/circles/' + circleId + '/habits$'))
  await expect(page.getByRole('heading', { level: 1, name: /共同习惯/ })).toBeVisible()
})

test('320px 大字与高对比度下名称完整，键盘焦点和强制色可辨认', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 1000 })
  await ready(page)
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.getByRole('checkbox', { name: /高对比度/ }).check()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  const menu = page.locator('.circle-tools-menu')
  await menu.locator('summary').click()
  await fits(page)
  const name = menu.locator('.circle-tool-name').first()
  expect(
    await name.evaluate((node) => parseFloat(getComputedStyle(node).fontSize)),
  ).toBeGreaterThanOrEqual(18)
  const first = menu.getByRole('button', { name: '共同回忆', exact: true })
  await menu.locator('summary').focus()
  await page.keyboard.press('Tab')
  await expect(first).toBeFocused()
  expect(await first.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('solid')
  const violations = (await new AxeBuilder({ page }).include('.circle-tools-menu').analyze())
    .violations
  expect(violations).toEqual([])
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  await fits(page)
  for (const label of await menu.locator('.circle-tool-name, .circle-tool-description').all()) {
    expect(await label.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  }
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(first).toHaveAttribute('aria-pressed', 'false')
  expect(await first.evaluate((node) => getComputedStyle(node).borderTopStyle)).toBe('solid')
  await fits(page)
})

test.describe('手机触摸操作', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('轻触入口整块区域即可选择工具，选中后保持当前位置提示', async ({ page }) => {
    await page.route('**/api/circles/' + circleId + '/files?*', (route) =>
      route.fulfill({
        json: {
          items: Array.from({ length: 18 }, (_, index) => ({
            id: index + 1,
            circleId,
            creatorId: 1,
            title: '圈子常用资料 ' + (index + 1),
            category: 'REFERENCE',
            description: '',
            currentVersion: 1,
            revision: 0,
            filename: '资料.txt',
            size: 64,
            contentType: 'text/plain',
            updatedAt: '2026-12-07T00:00:00Z',
            note: '',
            canManage: true,
          })),
          nextCursor: null,
        },
      }),
    )
    await ready(page)
    const menu = page.locator('.circle-tools-menu')
    await menu.locator('summary').tap()
    const entry = menu.getByRole('button', { name: '文件资料', exact: true })
    await entry.scrollIntoViewIfNeeded()
    await entry.locator('.circle-tool-description').tap()
    await expect(page).toHaveURL(/tab=files/)
    await expect(menu).not.toHaveAttribute('open')
    await expect(menu.locator('.circle-tool-current')).toHaveText('文件资料')
    await expect(page.locator('.library-card')).toHaveCount(18)
    await expect(menu.locator('summary')).toBeInViewport({ ratio: 1 })
    expect(
      await menu.locator('summary').evaluate((node) => {
        const box = node.getBoundingClientRect()
        return node.contains(
          document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
        )
      }),
    ).toBe(true)
    await fits(page)
  })
  test('滚到工具底部可以直接收起，并回到可操作的工具入口', async ({ page }) => {
    await ready(page)
    const menu = page.locator('.circle-tools-menu')
    await menu.locator('summary').tap()
    const close = menu.getByRole('button', { name: '收起工具', exact: true })
    await close.scrollIntoViewIfNeeded()
    await close.tap()
    await expect(menu).not.toHaveAttribute('open')
    await expect(menu.locator('summary')).toBeFocused()
    const box = (await menu.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThan(780)
    await menu.locator('summary').tap()
    await expect(menu).toHaveAttribute('open')
    await fits(page)
  })
})

test('共同回忆和日常的标题、总数与空态发布类型一致', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await ready(page, '?tab=memories')
  await expect(page.locator('.circle-home-records > .circle-home-heading h2')).toHaveText(
    '共同回忆',
  )
  await expect(page.locator('.circle-post-count')).toHaveCount(0)
  await expect(page.getByText('还没有共同回忆', { exact: true })).toBeVisible()
  await page
    .locator('.circle-home-heading')
    .getByRole('button', { name: '发起共同回忆', exact: true })
    .click()
  const composer = page.locator('.composer-modal')
  await expect(page.getByRole('dialog', { name: '发起共同回忆', exact: true })).toBeVisible()
  await expect(
    composer.getByRole('textbox', { name: '给这件事起个名字', exact: true }),
  ).toBeVisible()
  await expect(composer.locator('.composer-collaboration-hint')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '留下第一段回忆', exact: true }).click()
  await expect(
    composer.getByRole('textbox', { name: '给这件事起个名字', exact: true }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await page
    .getByRole('group', { name: '圈子主要内容' })
    .getByRole('button', { name: '日常', exact: true })
    .click()
  await expect(page.locator('.circle-home-records > .circle-home-heading h2')).toHaveText(
    '最新记录',
  )
  await expect(page.locator('.circle-post-count')).toHaveText('0 件小事')
  await page.getByRole('button', { name: '留下第一件小事', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '记一件小事', exact: true })).toBeVisible()
  await expect(
    composer.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }),
  ).toBeVisible()
  await expect(composer.locator('.composer-collaboration-hint')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('combobox', { name: '记录排序' }).click()
  await page.getByRole('option', { name: /最近互动/ }).click()
  await expect(page.locator('.circle-home-records > .circle-home-heading h2')).toHaveText(
    '圈内记录',
  )
  await expect(page.getByRole('region', { name: '圈内记录', exact: true })).toBeVisible()
  await fits(page)
})

for (const width of [320, 390, 430, 1440]) {
  test(`${width}px：参与筛选的标题、计数和发布类型与列表一致，退出后恢复排序`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await ready(page)
    await page.getByRole('combobox', { name: '记录排序' }).click()
    await page.getByRole('option', { name: /最近互动/ }).click()
    const filter = page.getByRole('checkbox', { name: '我参与过的共同回忆', exact: true })
    await filter.check()
    await expect(page.locator('.circle-home-records > .circle-home-heading h2')).toHaveText(
      '我参与过的共同回忆',
    )
    await expect(page.locator('.circle-post-count')).toHaveCount(0)
    await expect(page.getByRole('combobox', { name: '记录排序' })).toHaveCount(0)
    await fits(page)
    await page
      .locator('.circle-home-heading')
      .getByRole('button', { name: '发起共同回忆', exact: true })
      .click()
    await expect(page.getByRole('dialog', { name: '发起共同回忆', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '查看全部记录', exact: true }).click()
    await expect(filter).not.toBeChecked()
    await expect(page.locator('.circle-home-records > .circle-home-heading h2')).toHaveText(
      '圈内记录',
    )
    await expect(page.getByRole('combobox', { name: '记录排序' })).toContainText('最近互动')
    await ready(page, '?tab=memories')
    await filter.check()
    await page.getByRole('button', { name: '查看全部共同回忆', exact: true }).click()
    await expect(page.locator('.circle-home-records > .circle-home-heading h2')).toHaveText(
      '共同回忆',
    )
    await fits(page)
  })
}

test('慢请求和失败重试不把上一分类的记录显示为共同回忆', async ({ page }) => {
  const circle = await write(page.request, '/circles', {
    name: '分类切换-' + randomUUID().slice(0, 8),
    description: '',
    coverKey: 'forest',
  })
  const note = await write(page.request, '/posts', {
    kind: 'NOTE',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '一件普通小事',
    body: '普通记录不应出现在共同回忆分类。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  let failure = true
  await page.route('**/api/posts?*', async (route) => {
    const parameters = new URL(route.request().url()).searchParams
    if (parameters.get('circleId') !== String(circle.id) || parameters.get('kind') !== 'MEMORY') {
      await route.continue()
      return
    }
    if (failure) {
      await held
      await route.fulfill({ status: 503, json: { message: '共同回忆暂时不可用' } })
    } else {
      await route.fulfill({ json: { items: [], nextCursor: null } })
    }
  })
  try {
    await page.goto('/circles/' + circle.id)
    await expect(page.locator('[data-post-id="' + note.id + '"]')).toBeVisible()
    const menu = page.locator('.circle-tools-menu')
    await menu.locator('summary').click()
    await menu.getByRole('button', { name: '共同回忆', exact: true }).click()
    await expect(page.locator('.circle-home-records > .circle-home-heading h2')).toHaveText(
      '共同回忆',
    )
    await expect(page.locator('[data-post-id="' + note.id + '"]')).toHaveCount(0)
    await expect(page.getByRole('status').filter({ hasText: '正在翻看圈内记录' })).toBeVisible()
    release()
    await expect(
      page.getByRole('alert').filter({ hasText: /共同回忆暂时不可用|服务暂时/ }),
    ).toBeVisible()
    await expect(page.locator('[data-post-id="' + note.id + '"]')).toHaveCount(0)
    failure = false
    await page.getByRole('button', { name: '重新加载记录', exact: true }).click()
    await expect(page.getByText('还没有共同回忆', { exact: true })).toBeVisible()
    await page
      .getByRole('group', { name: '圈子主要内容' })
      .getByRole('button', { name: '日常', exact: true })
      .click()
    await expect(page.locator('[data-post-id="' + note.id + '"]')).toBeVisible()
    await fits(page)
  } finally {
    release()
  }
})

test('共同回忆从圈子入口发布、编辑并继续草稿时名称与内容类型一致', async ({ page }) => {
  const circle = await write(page.request, '/circles', {
    name: '回忆发布-' + randomUUID().slice(0, 8),
    description: '',
    coverKey: 'forest',
  })
  await page.goto('/circles/' + circle.id + '?tab=memories')
  await page
    .locator('.circle-home-heading')
    .getByRole('button', { name: '发起共同回忆', exact: true })
    .click()
  const composer = page.locator('.composer-modal')
  await expect(composer).toHaveAccessibleName('发起共同回忆')
  const title = '一起走过的小路-' + randomUUID().slice(0, 8)
  await composer.getByRole('textbox', { name: '给这件事起个名字', exact: true }).fill(title)
  await composer
    .getByRole('textbox', { name: '从你的视角开始，朋友可以接着补充', exact: true })
    .fill('我们都记得那天的晚风。')
  await composer.getByRole('button', { name: '发布', exact: true }).click()
  await expect(composer).not.toBeVisible()
  const records = await (
    await page.request.get('/api/posts?circleId=' + circle.id + '&kind=MEMORY')
  ).json()
  expect(records.items).toHaveLength(1)
  const record = records.items[0]
  expect(record).toMatchObject({ title, kind: 'MEMORY', circleId: circle.id, visibility: 'CIRCLE' })
  const card = page.locator('[data-post-id="' + record.id + '"]')
  await expect(card).toBeVisible()
  await card.locator('.post-more-menu > summary').click()
  await card.getByRole('button', { name: '编辑记录', exact: true }).click()
  await expect(composer).toHaveAccessibleName('编辑共同回忆')
  await composer
    .getByRole('textbox', { name: '从你的视角开始，朋友可以接着补充', exact: true })
    .fill('我们都记得那天的晚风，也记得路边的树。')
  await composer.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(composer).not.toBeVisible()
  await expect(card).toContainText('也记得路边的树')
  await page
    .locator('.circle-home-heading')
    .getByRole('button', { name: '发起共同回忆', exact: true })
    .click()
  await composer.getByRole('textbox', { name: '给这件事起个名字', exact: true }).fill('下一次见面')
  await composer
    .getByRole('textbox', { name: '从你的视角开始，朋友可以接着补充', exact: true })
    .fill('写到一半，明天再继续。')
  await composer.getByRole('button', { name: '保存草稿', exact: true }).click()
  await expect(composer).not.toBeVisible()
  await page.goto('/drafts')
  await page
    .locator('[data-draft-id]')
    .filter({ hasText: '下一次见面' })
    .getByRole('button', { name: '继续写', exact: true })
    .click()
  await expect(composer).toHaveAccessibleName('继续写草稿')
  await expect(
    composer.getByRole('textbox', { name: '给这件事起个名字', exact: true }),
  ).toHaveValue('下一次见面')
  await page.keyboard.press('Escape')
})
