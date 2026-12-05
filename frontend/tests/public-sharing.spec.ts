import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
import type { Post, PublicationStatus } from '../src/types'

async function write(
  request: APIRequestContext,
  method: 'post' | 'patch' | 'delete',
  url: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](url, { headers: { [csrf.headerName]: csrf.token }, data })
}

async function note(
  request: APIRequestContext,
  title: string,
  circleId?: number,
  mediaIds: string[] = [],
): Promise<Post> {
  const response = await write(request, 'post', '/api/posts', {
    kind: 'NOTE',
    visibility: circleId ? 'CIRCLE' : 'SELF',
    circleId,
    title,
    body: '这是我主动分享的一个下午。',
    occurredOn: '2026-08-16',
    timeLabel: '有海风的下午',
    location: '海边步道',
    linkUrl: 'https://example.com/story',
    mediaIds,
  })
  await expect(response).toBeOK()
  return response.json()
}

test.beforeEach(async ({ page }) => {
  // 等待真实登录完成，再执行后续 API 请求，避免仅见到页面框架就开始写数据。
  await expect(
    await write(page.request, 'post', '/api/auth/login', {
      username: 'demo',
      password: 'Between2026!',
    }),
  ).toBeOK()
})

test('预览确认后匿名阅读图文、可选字段与撤回，手机布局和无障碍', async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible()
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const upload = await page.request.post('/api/media', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: {
      file: {
        name: 'coast.jpg',
        mimeType: 'image/jpeg',
        buffer: await readFile('public/images/coast.jpg'),
      },
    },
  })
  await expect(upload).toBeOK()
  const media = await upload.json()
  const post = await note(page.request, '给朋友看的一天 · ' + Date.now(), undefined, [media.id])
  await page.goto('/profile')
  const card = page.locator('[data-post-id="' + post.id + '"]')
  await card.locator('summary[aria-label="记录更多操作"]').click()
  await card.getByRole('button', { name: '创建公开链接', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '创建公开链接 · 持链接的人可查看' })
  await expect(modal.getByRole('button', { name: '确认并创建公开链接' })).toBeDisabled()
  await expect(modal.getByLabel('发生时间', { exact: true })).not.toBeChecked()
  await expect(modal.getByLabel('地点', { exact: true })).not.toBeChecked()
  await expect(modal.getByLabel('外部链接', { exact: true })).not.toBeChecked()
  const preview = modal.getByRole('region', { name: '访客看到的内容' })
  await expect(preview.getByText('海边步道', { exact: true })).toHaveCount(0)
  await modal.getByLabel('地点', { exact: true }).check()
  await expect(preview.getByText('海边步道', { exact: true })).toBeVisible()
  await modal.getByLabel('我已检查正文和照片，确认可向持链接的人公开').check()
  await modal.getByRole('button', { name: '确认并创建公开链接' }).click()
  const shareUrl = await modal.getByLabel('公开链接', { exact: true }).inputValue()
  expect(new URL(shareUrl).pathname).toMatch(new RegExp('^/share/[0-9a-f-]{36}$'))

  const anonymous = await browser.newContext({ baseURL })
  try {
    const visitor = await anonymous.newPage()
    const errors: string[] = []
    visitor.on('pageerror', (e) => errors.push(e.message))
    await visitor.goto(shareUrl)
    await expect(visitor.getByText(post.body, { exact: true })).toBeVisible()
    await expect(visitor.getByText('海边步道', { exact: true })).toBeVisible()
    await expect(visitor.getByText('有海风的下午', { exact: true })).toHaveCount(0)
    await expect(visitor.getByRole('link', { name: 'https://example.com/story' })).toHaveCount(0)
    await expect(visitor.getByRole('navigation', { name: '主导航' })).toHaveCount(0)
    await expect(visitor.getByRole('link', { name: '登录后举报' })).toBeVisible()
    const image = visitor.getByRole('img', { name: post.title + ' · 照片 1' })
    await expect(image).toBeVisible()
    await expect
      .poll(() => image.evaluate((img) => (img as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0)
    const publicImageUrl = await image.getAttribute('src')
    expect(publicImageUrl).toContain('/api/public/posts/')
    expect((await visitor.request.get('/api/posts/' + post.id)).status()).toBe(401)
    expect((await visitor.request.get('/api/media/' + media.id)).status()).toBe(401)
    await visitor.screenshot({
      path: testInfo.outputPath('public-share-desktop.png'),
      fullPage: true,
    })
    for (const width of [390, 320]) {
      await visitor.setViewportSize({ width, height: 844 })
      expect(
        await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
    }
    await visitor.screenshot({
      path: testInfo.outputPath('public-share-mobile.png'),
      fullPage: true,
    })
    const audit = await new AxeBuilder({ page: visitor })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(audit.violations).toEqual([])
    await page.bringToFront()
    await modal.getByRole('button', { name: '撤回分享' }).click()
    await expect(modal.getByLabel('公开链接', { exact: true })).toHaveCount(0)
    expect((await anonymous.request.get(publicImageUrl!)).status()).toBe(404)
    await visitor.bringToFront()
    await visitor.reload()
    await expect(visitor.getByRole('heading', { name: '这篇分享暂时无法查看' })).toBeVisible()
    await expect(visitor.getByText(post.body, { exact: true })).toHaveCount(0)
    await expect(visitor.getByRole('img')).toHaveCount(0)
    expect(errors).toEqual([])
  } finally {
    await anonymous.close()
  }
})

test('编辑撤回旧链接，重新确认生成新链接，过时预览不能发布', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible()
  const post = await note(page.request, '公开编辑测试 · ' + Date.now())
  await page.goto('/profile')
  const card = page.locator('[data-post-id="' + post.id + '"]')
  await card.locator('summary[aria-label="记录更多操作"]').click()
  await card.getByRole('button', { name: '创建公开链接', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '创建公开链接 · 持链接的人可查看' })
  await modal.getByLabel('我已检查正文和照片，确认可向持链接的人公开').check()
  await modal.getByRole('button', { name: '确认并创建公开链接' }).click()
  const oldUrl = await modal.getByLabel('公开链接', { exact: true }).inputValue()
  await modal.getByRole('button', { name: '关闭', exact: true }).click()
  await card.locator('.post-more-menu > summary').click()
  await card.getByRole('button', { name: '编辑记录', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '编辑这件小事' })
  await editor.locator('textarea').first().fill('编辑后的正文，需要重新确认分享。')
  await editor.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(editor).not.toBeVisible()
  const oldToken = new URL(oldUrl).pathname.split('/').at(-1)
  expect((await page.request.get('/api/public/posts/' + oldToken)).status()).toBe(404)
  await card.locator('summary[aria-label="记录更多操作"]').click()
  await card.getByRole('button', { name: '创建公开链接', exact: true }).click()
  await expect(modal.getByText('编辑后的正文，需要重新确认分享。', { exact: true })).toBeVisible()
  await expect(modal.getByLabel('公开链接', { exact: true })).toHaveCount(0)
  await modal.getByLabel('我已检查正文和照片，确认可向持链接的人公开').check()
  await modal.getByRole('button', { name: '确认并创建公开链接' }).click()
  const nextUrl = await modal.getByLabel('公开链接', { exact: true }).inputValue()
  expect(nextUrl).not.toBe(oldUrl)
  await modal.getByLabel('发生时间', { exact: true }).check()
  await modal.getByLabel('我已检查正文和照片，确认可向持链接的人公开').check()
  await expect(
    await write(page.request, 'patch', '/api/posts/' + post.id, {
      revision: 1,
      title: post.title,
      body: '另一处编辑产生的新版本',
      occurredOn: post.occurredOn,
      timeLabel: post.timeLabel,
      location: post.location,
      linkUrl: post.linkUrl,
      mediaIds: [],
    }),
  ).toBeOK()
  await modal.getByRole('button', { name: '确认更新公开链接' }).click()
  await expect(modal.getByRole('alert')).toContainText('记录已更新')
  await expect(modal.getByRole('button', { name: '确认更新公开链接' })).toHaveCount(0)
})

test('非圈内访客举报公开分享，授权审核员只审核公开内容', async ({ page, browser, baseURL }) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible()
  const creation = await write(page.request, 'post', '/api/circles', {
    name: '公开与私密边界',
    description: '',
    coverKey: 'forest',
  })
  await expect(creation).toBeOK()
  const circle = await creation.json()
  const post = await note(page.request, '公开举报闭环 · ' + Date.now(), circle.id)
  const published = await write(page.request, 'post', '/api/posts/' + post.id + '/publish-public', {
    revision: 0,
    confirmed: true,
  })
  await expect(published).toBeOK()
  const status: PublicationStatus = await published.json()
  const reporter = await browser.newContext({ baseURL })
  const reviewer = await browser.newContext({ baseURL })
  try {
    const signup = await write(reporter.request, 'post', '/api/auth/register', {
      username: 'public_' + Date.now(),
      password: 'Sharing2026!',
      confirmPassword: 'Sharing2026!',
      displayName: '公开访客',
    })
    await expect(signup).toBeOK()
    const reportPage = await reporter.newPage()
    await reportPage.goto(status.path!)
    await reportPage.getByRole('button', { name: '举报分享' }).click()
    const reportModal = reportPage.getByRole('dialog', { name: '告诉我们哪里需要留意' })
    await selectOption(reportModal.getByLabel('举报原因'), 'PRIVACY')
    await reportModal.getByLabel('补充说明（可选）').fill('公开分享举报自动化验证')
    await reportModal.getByRole('button', { name: '提交举报' }).click()
    await expect(reportModal).not.toBeVisible()
    expect((await reporter.request.get('/api/posts/' + post.id)).status()).toBe(404)
    await expect(
      await write(reviewer.request, 'post', '/api/auth/login', {
        username: 'xiaolin',
        password: 'Between2026!',
      }),
    ).toBeOK()
    const reviewPage = await reviewer.newPage()
    await reviewPage.goto('/community-safety')
    const item = reviewPage.getByRole('article').filter({ hasText: '公开分享举报自动化验证' })
    await expect(item.getByText('公开分享', { exact: true })).toBeVisible()
    await expect(item.getByText('公开与私密边界', { exact: true })).toHaveCount(0)
    expect((await reviewer.request.get('/api/posts/' + post.id)).status()).toBe(404)
    await item.getByLabel('处理说明（必填）').fill('确认公开分享审核权限。')
    await item.getByRole('button', { name: '隐藏内容' }).click()
    await expect(item).toHaveCount(0)
    await reportPage.reload()
    await expect(reportPage.getByRole('heading', { name: '这篇分享暂时无法查看' })).toBeVisible()
    await reportPage.goto('/community-safety')
    await expect(reportPage.getByText('已隐藏处理', { exact: true })).toBeVisible()
  } finally {
    await reporter.close()
    await reviewer.close()
  }
})
