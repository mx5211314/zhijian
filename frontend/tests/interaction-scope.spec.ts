import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { clickCircleManagement } from './helpers/circle-navigation'

async function write(page: Page, path: string, data: unknown) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const response = await page.request.post('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  return response.json()
}
async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
}
async function circle(page: Page) {
  return write(page, '/circles', {
    name: '交互范围-' + randomUUID().slice(0, 8),
    description: '',
    coverKey: 'coast',
  })
}
async function post(page: Page, circleId: number, body: string, title = '') {
  return write(page, '/posts', {
    kind: 'NOTE',
    visibility: 'CIRCLE',
    circleId,
    title,
    body,
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(['http://127.0.0.1:5391', 'http://127.0.0.1:5174']).toContain(baseURL)
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page, '/auth/login', { username: 'demo', password: 'Between2026!' })
})

test('四档记录点击范围明确，正文可选、内部操作独立、成员包括自己', async ({ page }) => {
  const group = await circle(page)
  const short = await post(page, group.id, '今天在树下走了一会儿。')
  const long = await post(page, group.id, '一起走过的小路，值得慢慢记录。'.repeat(45), '长篇故事')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await ready(page, '/circles/' + group.id)
    const card = page.locator('[data-post-id="' + short.id + '"]')
    const entry = card.getByRole('button', { name: '查看详情', exact: true })
    await expect(entry).toBeVisible()
    expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await page.mouse.move(0, 0)
    const appearance = () =>
      card.evaluate((el) => {
        const s = getComputedStyle(el)
        return [s.borderColor, s.boxShadow, s.transform]
      })
    const before = await appearance()
    await card.locator('.post-text').hover()
    await expect.poll(appearance).toEqual(before)
    await card.locator('.post-text').click()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    expect(
      await card.locator('.post-text').evaluate((el) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        const selection = getSelection()!
        selection.removeAllRanges()
        selection.addRange(range)
        return selection.toString()
      }),
    ).toBe(short.body)
    await entry.focus()
    await page.keyboard.press('Enter')
    const detail = page.locator('dialog[open]').filter({ has: page.locator('#story-post-text') })
    await expect(detail.locator('#story-post-text')).toContainText(short.body)
    await detail.getByLabel('记录详情更多操作', { exact: true }).click()
    await expect(detail.getByRole('button', { name: '创建公开链接', exact: true })).toBeVisible()
    await detail.getByRole('button', { name: '关闭', exact: true }).click()
    await expect(entry).toBeFocused()
    const bookmark = card.getByRole('button', { name: /收藏记录|已收藏，点击取消收藏/ })
    const wasBookmarked = await bookmark.getAttribute('aria-pressed')
    await bookmark.click()
    await expect(bookmark).toHaveAttribute(
      'aria-pressed',
      wasBookmarked === 'true' ? 'false' : 'true',
    )
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    const longCard = page.locator('[data-post-id="' + long.id + '"]')
    await expect(longCard.getByRole('button', { name: '阅读全文', exact: true })).toBeVisible()
    await longCard.locator('.post-title').click()
    await expect(detail.locator('#story-post-text')).toContainText('一起走过的小路，值得慢慢记录。')
    await detail.getByRole('button', { name: '关闭', exact: true }).click()
    await page.getByRole('button', { name: /1 位成员/ }).click()
    const members = page.getByRole('dialog', { name: '圈子里的我们' })
    await expect(members.getByText('我', { exact: true })).toHaveCount(1)
    await expect(members.getByText('圈主', { exact: true })).toBeVisible()
    await noOverflow(page)
    await members.getByRole('button', { name: '关闭', exact: true }).click()
  }
  await ready(page, '/circles')
  await expect(page.getByRole('link').filter({ hasText: group.name })).toContainText('1 位成员')
})

test('公开入口四档可达，复制拒绝是中性指引且重试清除，确认前不公开', async ({ page }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw new DOMException('Denied', 'NotAllowedError')
        },
      },
    })
    document.execCommand = () => false
  })
  const group = await circle(page)
  const item = await post(page, group.id, '需要确认才会公开的一段正文。', '公开范围核对')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await ready(page, '/circles/' + group.id)
    const card = page.locator('[data-post-id="' + item.id + '"]')
    await card.locator('summary[aria-label="记录更多操作"]').click()
    const entry = card.getByRole('button', { name: '创建公开链接', exact: true })
    expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await entry.click()
    const modal = page.getByRole('dialog', { name: '创建公开链接 · 持链接的人可查看' })
    await expect(modal).toContainText('包括圈外的人')
    await expect(modal.getByRole('button', { name: '确认并创建公开链接' })).toBeDisabled()
    await expect(modal.getByLabel('公开链接', { exact: true })).toHaveCount(0)
    await noOverflow(page)
    if (width === 390) await page.screenshot({ path: info.outputPath('public-scope-390.png') })
    await modal.getByRole('button', { name: '关闭', exact: true }).click()
  }
  const unpublished = await (
    await page.request.get('/api/posts/' + item.id + '/publication')
  ).json()
  expect(unpublished.active).toBe(false)
  await page.locator('[data-post-id="' + item.id + '"] summary[aria-label="记录更多操作"]').click()
  await page
    .locator('[data-post-id="' + item.id + '"]')
    .getByRole('button', { name: '创建公开链接' })
    .click()
  const modal = page.getByRole('dialog', { name: '创建公开链接 · 持链接的人可查看' })
  await modal.getByLabel('我已检查正文和照片，确认可向持链接的人公开').check()
  await modal.getByRole('button', { name: '确认并创建公开链接' }).click()
  const input = modal.getByLabel('公开链接', { exact: true })
  await expect(input).not.toHaveValue('')
  await modal.getByRole('button', { name: '复制链接', exact: true }).click()
  await expect(modal.getByRole('alert')).toHaveCount(0)
  const guidance = modal.locator('.copy-guidance')
  await expect(guidance.getByRole('status')).toHaveText('浏览器未允许自动复制')
  await expect(guidance).toContainText('手机长按')
  expect(await guidance.locator('.error-text').count()).toBe(0)
  await expect(input).toBeFocused()
  expect(
    await input.evaluate((el) => {
      const i = el as HTMLInputElement
      return i.selectionEnd! - i.selectionStart!
    }),
  ).toBe((await input.inputValue()).length)
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {} },
    }),
  )
  await modal.getByRole('button', { name: '复制链接', exact: true }).click()
  await expect(guidance).toHaveCount(0)
})

test('邀请检查接口失败保留错误，不误报手动复制', async ({ page }) => {
  const group = await circle(page)
  await ready(page, '/circles/' + group.id)
  await clickCircleManagement(page, '邀请朋友')
  const modal = page.getByRole('dialog', { name: '好朋友，就差你了' })
  const copy = modal.getByRole('button', { name: '复制链接', exact: true })
  await expect(copy).toBeEnabled()
  await page.route('**/api/circles/' + group.id + '/invites', (route) =>
    route.fulfill({ status: 503, json: { message: '核对服务暂不可用' } }),
  )
  await copy.click()
  await expect(modal.getByRole('alert')).toContainText('邀请状态暂时无法确认')
  await expect(modal.locator('.copy-guidance')).toHaveCount(0)
})

test('四档真实离线加草稿和新版默认折叠，展开限高且提示随内容滚动', async ({
  page,
  context,
}, info) => {
  await page.addInitScript(() => {
    const registration = Object.assign(new EventTarget(), {
      waiting: { postMessage: () => {} },
      update: async () => {},
    })
    const serviceWorker = Object.assign(new EventTarget(), {
      controller: {},
      register: async () => registration,
      ready: Promise.resolve(registration),
    })
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker })
  })
  const group = await circle(page)
  const item = await post(
    page,
    group.id,
    '页面最后一条可以完整滚动到状态提示上方。',
    '底部阅读核对',
  )
  await ready(page, '/circles/' + group.id)
  const status = page.getByRole('complementary', { name: '写作与应用状态' })
  await expect(status).toContainText('有新版可用')
  await page.evaluate(() => {
    const owner = JSON.parse(localStorage.getItem('between:writing-owner')!)
    localStorage.setItem(
      'between:writing:scope-status-draft',
      JSON.stringify({
        id: 'scope-status-draft',
        ownerId: owner.id,
        mode: 'new',
        revision: 0,
        content: {
          kind: 'NOTE',
          visibility: 'SELF',
          title: '',
          body: '本机未同步正文',
          timeLabel: '',
          location: '',
          linkUrl: '',
          mediaIds: [],
        },
        images: [],
        photoIds: [],
        baseline: '',
        updatedAt: Date.now(),
        dirty: true,
      }),
    )
    window.dispatchEvent(new Event('between:local-drafts-changed'))
  })
  await expect(status.getByRole('button', { name: '还有 1 项状态' })).toBeVisible()
  await context.setOffline(true)
  const metrics = []
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 700 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(status.getByRole('button', { name: '还有 2 项状态' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    await expect(status.getByRole('status')).toHaveCount(1)
    await expect(status).toContainText('网络已断开')
    await expect(status.getByRole('button', { name: '恢复未完成内容' })).toHaveCount(0)
    const collapsed = (await status.boundingBox())!
    await status.getByRole('button', { name: '还有 2 项状态' }).click()
    await expect(status.getByRole('status')).toHaveCount(3)
    await expect(status.getByRole('button', { name: '更新并刷新' })).toBeDisabled()
    const expanded = (await status.boundingBox())!
    expect(expanded.height).toBeLessThanOrEqual(295)
    for (const target of await status.locator('button, a').all())
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await expect(page.locator('.writing-status-space')).toHaveCount(0)
    expect(await status.evaluate(element => getComputedStyle(element).position)).toBe('static')
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const cardBottom = await page
      .locator('[data-post-id="' + item.id + '"]')
      .evaluate((el) => el.getBoundingClientRect().bottom)
    expect(cardBottom).toBeLessThanOrEqual(700)
    await noOverflow(page)
    metrics.push({ width, collapsed, expanded, cardBottom })
    if (width === 390) await page.screenshot({ path: info.outputPath('multi-status-390.png') })
    await status.getByRole('button', { name: '收起其他状态' }).click()
  }
  await info.attach('四档多状态尺寸', {
    body: JSON.stringify(metrics),
    contentType: 'application/json',
  })
  await context.setOffline(false)
  await expect(status).toContainText('有本机草稿待同步')
  await expect(status.getByRole('button', { name: '还有 1 项状态' })).toBeVisible()
  await page.evaluate(() => {
    localStorage.removeItem('between:writing:scope-status-draft')
    window.dispatchEvent(new Event('between:local-drafts-changed'))
  })
  await expect(status).toContainText('有新版可用')
  await expect(status.locator('.writing-status-toggle')).toHaveCount(0)
})
