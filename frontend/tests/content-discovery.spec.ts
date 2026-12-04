import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { openAccessibility } from './helpers/accessibility'

async function write(request: APIRequestContext, path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  return response.json()
}
async function account(page: Page) {
  const suffix = randomUUID().slice(0, 8)
  const { user } = await write(page.request, '/auth/register', {
    username: 'filter_' + suffix,
    password: 'FilterTest2026!',
    confirmPassword: 'FilterTest2026!',
    displayName: '筛选作者' + suffix,
  })
  const circle = await write(page.request, '/circles', {
    name: '筛选范围' + suffix,
    description: '',
    coverKey: 'coast',
  })
  return { user, circle }
}
async function record(request: APIRequestContext, circleId: number, title: string, extra = {}) {
  return write(request, '/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId,
    title,
    body: '海风与我们共同的回忆。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
    ...extra,
  })
}
async function ready(page: Page, path = '/') {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
  await expect(page.getByRole('region', { name: '记录列表' })).toHaveAttribute('aria-busy', 'false')
}
async function select(page: Page, name: string, option: string) {
  await page.getByRole('combobox', { name, exact: true }).click()
  await page
    .getByRole('listbox', { name, exact: true })
    .getByRole('option')
    .filter({ hasText: option })
    .click()
}
const searchRegion = (page: Page) => page.getByRole('region', { name: '记录搜索与筛选' })
const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
async function date(page: Page, label: string) {
  await page.getByRole('button', { name: new RegExp('^' + label + ' ') }).click()
  const picker = page.getByRole('group', { name: label + '选择器', exact: true })
  await expect(picker).toBeVisible()
  const box = (await picker.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  const children = await picker
    .locator('.date-picker-header, .date-picker-header button, .date-picker-footer')
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const b = node.getBoundingClientRect()
        return { left: b.left, right: b.right, width: b.width, text: node.textContent }
      }),
    )
  for (const child of children) {
    expect(child.left, JSON.stringify(children)).toBeGreaterThanOrEqual(box.x - 1)
    expect(child.right, JSON.stringify(children)).toBeLessThanOrEqual(box.x + box.width + 1)
  }
  await picker.locator('[data-date="' + today() + '"]').click()
}

for (const width of [320, 390, 430, 1440])
  test(width + 'px 当前条件逐项清除、最近词选中、日期与快捷条件可操作', async ({ page }, info) => {
    const { user, circle } = await account(page)
    await record(page.request, circle.id, '海风里的共同故事')
    await page.setViewportSize({ width, height: 950 })
    await ready(page)
    const search = searchRegion(page),
      input = search.getByRole('searchbox')
    await input.fill('海风')
    await input.press('Enter')
    const recent = search.getByRole('button', { name: '搜索：海风', exact: true })
    await expect(recent).toHaveAttribute('aria-pressed', 'true')
    await recent.focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    expect(await recent.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('solid')
    await search.getByRole('button', { name: /^筛选/ }).click()
    await select(page, '按圈子筛选', circle.name)
    await select(page, '按作者筛选', user.displayName)
    await date(page, '发布开始日期')
    await date(page, '发布结束日期')
    const quick = search.getByRole('group', { name: '快捷筛选', exact: true })
    await expect(quick.getByRole('checkbox')).toHaveCount(3)
    await quick.getByRole('checkbox', { name: '只看共同回忆', exact: true }).check()
    await quick.getByRole('checkbox', { name: '只看有照片的内容', exact: true }).check()
    await expect(search.locator('.content-search-chip')).toHaveCount(7)
    await search.getByRole('button', { name: '清除发布结束日期', exact: true }).click()
    await expect(
      search.getByRole('button', { name: '清除条件：开始：' + today(), exact: true }),
    ).toBeVisible()
    await expect(
      search.getByRole('button', { name: '清除条件：结束：' + today(), exact: true }),
    ).toHaveCount(0)
    await search.getByRole('button', { name: '清除条件：关键词：海风', exact: true }).click()
    await expect(input).toHaveValue('')
    await expect(recent).toHaveAttribute('aria-pressed', 'false')
    await expect(
      search.getByRole('button', { name: '清除条件：' + user.displayName, exact: true }),
    ).toBeVisible()
    await search.getByRole('button', { name: '清除条件：有照片', exact: true }).click()
    await expect(quick.getByRole('checkbox', { name: '只看共同回忆', exact: true })).toBeChecked()
    await expect(page.locator('[data-post-id]')).toHaveCount(1)
    const geometry = []
    for (const button of await search
      .locator('.content-search-chip button, .date-filter-clear')
      .all()) {
      const box = (await button.boundingBox())!
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
      geometry.push({ width: box.width, height: box.height })
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    )
    if (width === 390) {
      await page.screenshot({ path: info.outputPath('filters-390.png'), fullPage: true })
      expect(
        (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
      ).toEqual([])
    }
    await info.attach('筛选触控尺寸', {
      body: JSON.stringify({ width, geometry }),
      contentType: 'application/json',
    })
    await search.getByRole('button', { name: '清除发布开始日期', exact: true }).click()
    await search.getByRole('button', { name: '清除条件：' + circle.name, exact: true }).click()
    await expect(search.getByRole('combobox', { name: '按圈子筛选', exact: true })).toContainText(
      '全部圈子与私密空间',
    )
    await expect(
      search.getByRole('button', { name: '清除条件：' + user.displayName, exact: true }),
    ).toBeVisible()
    await expect(search.getByRole('combobox', { name: '按作者筛选', exact: true })).toContainText(
      user.displayName,
    )
    await search.getByRole('button', { name: '全部清除', exact: true }).click()
    await expect(search.locator('.content-search-chip')).toHaveCount(0)
    await expect(page.locator('[data-post-id]')).toHaveCount(1)
  })

test('参与筛选实际请求、组合条件、普通排序记忆与刷新恢复', async ({ page }) => {
  const { circle } = await account(page)
  await record(page.request, circle.id, '自己的共同回忆')
  await record(page.request, circle.id, '普通日常', { kind: 'NOTE' })
  await ready(page)
  await select(page, '记录排序', '事情发生时间')
  const search = searchRegion(page)
  await search.getByRole('button', { name: /^筛选/ }).click()
  await select(page, '按圈子筛选', circle.name)
  await select(page, '按内容类型筛选', '日常')
  const response = page.waitForResponse((r) => {
    const u = new URL(r.url())
    return u.pathname === '/api/posts' && u.searchParams.get('sort') === 'participated' && r.ok()
  })
  await search.getByRole('checkbox', { name: '我参与过的共同回忆', exact: true }).check()
  const request = new URL((await response).url())
  expect(request.searchParams.get('circleId')).toBe(String(circle.id))
  expect(request.searchParams.get('kind')).toBe('NOTE')
  expect(request.searchParams.has('participated')).toBe(false)
  await expect(page.locator('[data-post-id]')).toHaveCount(0)
  await page.getByRole('button', { name: '查看全部记录', exact: true }).click()
  await expect(search.getByRole('button', { name: '清除条件：日常', exact: true })).toBeVisible()
  await expect(page.locator('[data-post-id] .post-title')).toHaveText(['普通日常'])
  await expect(page.getByRole('combobox', { name: '记录排序', exact: true })).toContainText(
    '事情发生时间',
  )
  await search.getByRole('button', { name: '清除条件：日常', exact: true }).click()
  await search.getByRole('checkbox', { name: '我参与过的共同回忆', exact: true }).check()
  await expect(page.locator('[data-post-id] .post-title')).toHaveText(['自己的共同回忆'])
  await page.reload()
  await expect(
    search.getByRole('button', { name: '清除条件：我参与过的共同回忆', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('combobox', { name: '记录排序', exact: true })).toHaveCount(0)
  await search.getByRole('button', { name: '清除条件：我参与过的共同回忆', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '记录排序', exact: true })).toContainText(
    '事情发生时间',
  )
  await ready(page, '/memories')
  await search.getByRole('button', { name: /^筛选/ }).click()
  await expect(
    search.getByRole('checkbox', { name: '我参与过的共同回忆', exact: true }),
  ).toBeVisible()
  await expect(search.getByRole('button', { name: '清除条件：共同回忆', exact: true })).toHaveCount(
    0,
  )
  await ready(page, '/saved')
  await search.getByRole('button', { name: /^筛选/ }).click()
  await expect(
    search.getByRole('checkbox', { name: '我参与过的共同回忆', exact: true }),
  ).toHaveCount(0)
})

test('旧参与排序迁移成筛选，圈子返回与刷新保留普通排序', async ({ page }) => {
  const { circle } = await account(page)
  await record(page.request, circle.id, '参与过的回忆')
  await record(page.request, circle.id, '普通记录', { kind: 'NOTE' })
  await ready(page)
  await page.addInitScript((circleId) => {
    if (sessionStorage.getItem('content-discovery-migration-seeded')) return
    const owner = JSON.parse(localStorage.getItem('between:writing-owner')!)
    const journal = JSON.parse(sessionStorage.getItem('between:browsing:v1')!)
    journal.owner = owner.id + ':' + owner.grant
    for (const key of ['feed:/', 'circle:' + circleId + ':all'])
      journal.entries[key] = {
        state: { recordSort: 'participated' },
        count: 0,
        position: { top: 0 },
        at: Date.now(),
      }
    sessionStorage.setItem('between:browsing:v1', JSON.stringify(journal))
    sessionStorage.setItem('content-discovery-migration-seeded', 'true')
  }, circle.id)
  await page.reload()
  const search = searchRegion(page)
  await expect(
    search.getByRole('button', { name: '清除条件：我参与过的共同回忆', exact: true }),
  ).toBeVisible()
  await expect(page.locator('[data-post-id] .post-title')).toHaveText(['参与过的回忆'])
  await search.getByRole('button', { name: '清除条件：我参与过的共同回忆', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '记录排序', exact: true })).toContainText(
    '最新发布',
  )
  await page.goto('/circles/' + circle.id)
  const checkbox = page.getByRole('checkbox', { name: '我参与过的共同回忆', exact: true })
  await expect(checkbox).toBeChecked()
  await expect(page.locator('[data-post-id] .post-title')).toHaveText(['参与过的回忆'])
  await checkbox.uncheck()
  await select(page, '记录排序', '有照片优先')
  await checkbox.check()
  await page.reload()
  await expect(checkbox).toBeChecked()
  await checkbox.uncheck()
  await expect(page.getByRole('combobox', { name: '记录排序', exact: true })).toContainText(
    '有照片优先',
  )
})

test('320px 触摸操作可选日期、独立清除并切换参与筛选', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 900 },
    isMobile: true,
    hasTouch: true,
  })
  try {
    const page = await context.newPage()
    const { circle } = await account(page)
    await record(page.request, circle.id, '触摸操作的共同回忆')
    await ready(page)
    const search = searchRegion(page)
    await search.getByRole('button', { name: /^筛选/ }).tap()
    await page.getByRole('button', { name: /^发布开始日期 / }).tap()
    await page
      .getByRole('group', { name: '发布开始日期选择器', exact: true })
      .locator('[data-date="' + today() + '"]')
      .tap()
    await search.getByRole('button', { name: '清除发布开始日期', exact: true }).tap()
    await expect(search.getByRole('button', { name: '清除发布开始日期', exact: true })).toHaveCount(
      0,
    )
    const checkbox = search.getByRole('checkbox', { name: '我参与过的共同回忆', exact: true })
    await checkbox.tap()
    await expect(checkbox).toBeChecked()
    await expect(page.locator('[data-post-id]')).toHaveCount(1)
    await search.getByRole('button', { name: '清除条件：我参与过的共同回忆', exact: true }).tap()
    await expect(checkbox).not.toBeChecked()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    )
  } finally {
    await context.close()
  }
})

test('发布后的圈友提及清楚可读，手机大字与圈子参与选项不溢出', async ({ page }, info) => {
  await write(page.request, '/auth/login', { username: 'demo', password: 'Between2026!' })
  const circles = await (await page.request.get('/api/circles')).json()
  const circle = circles.find((row: { name: string }) => row.name === '周末出逃计划')
  const members = await (await page.request.get('/api/circles/' + circle.id + '/members')).json()
  const friend = members.find(
    (row: { user: { username: string } }) => row.user.username === 'xiaolin',
  ).user
  const item = await record(page.request, circle.id, '提及样式-' + randomUUID().slice(0, 8), {
    mentionUserIds: [friend.id],
  })
  await page.goto('/circles/' + circle.id)
  const tag = page.locator('[data-post-id="' + item.id + '"] .mention-tags > span')
  await expect(tag).toHaveText('@小林')
  const styles = await tag.evaluate((node) => {
    const s = getComputedStyle(node)
    return {
      color: s.color,
      background: s.backgroundColor,
      border: s.borderTopWidth,
      weight: s.fontWeight,
    }
  })
  expect(styles.border).toBe('1px')
  expect(Number(styles.weight)).toBeGreaterThanOrEqual(600)
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 950 })
    const label = page.locator('.circle-participation-filter')
    expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    )
  }
  await page.setViewportSize({ width: 320, height: 950 })
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.keyboard.press('Escape')
  await page.getByRole('checkbox', { name: '我参与过的共同回忆', exact: true }).check()
  await expect(page.getByRole('combobox', { name: '记录排序', exact: true })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
  await info.attach('提及计算样式', {
    body: JSON.stringify(styles),
    contentType: 'application/json',
  })
  await page.screenshot({ path: info.outputPath('mention-large-320.png'), fullPage: true })
})
