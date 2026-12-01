import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { confirmPhotoReview } from './helpers/photo-review'

async function create(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response.json()
}
async function account(page: Page) {
  const suffix = randomUUID().slice(0, 8)
  const user = await create(page.request, '/api/auth/register', {
    username: 'organize_' + suffix,
    password: 'OrganizeTest2026!',
    confirmPassword: 'OrganizeTest2026!',
    displayName: '整理测试',
  })
  const circle = await create(page.request, '/api/circles', {
    name: '内容整理 ' + suffix,
    description: '',
    coverKey: 'coast',
  })
  return { user, circle }
}
async function option(page: Page, label: string, choice: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page
    .getByRole('listbox', { name: label, exact: true })
    .getByRole('option', { name: choice, exact: true })
    .click()
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true)
}

test('组合搜索、文本高亮、收藏夹新建移动重命名删除和排序', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const { circle } = await account(page)
  const record = await create(page.request, '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '海风里的旧照片',
    body: '海风留下了故事，<img src=x onerror=alert(1)> 也只是文本。',
    occurredOn: '2018-08-16',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await create(page.request, '/api/posts', {
    kind: 'NOTE',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '山路日常',
    body: '普通日常',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await page.goto('/')
  const search = page.getByRole('region', { name: '记录搜索与筛选' })
  await search.getByLabel('搜索有权限查看的记录').fill('海风')
  await search.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await expect(page.locator('[data-post-id] mark')).toHaveCount(2)
  await expect(page.locator('[data-post-id] .post-text img')).toHaveCount(0)
  await search.getByRole('button', { name: /^筛选/ }).click()
  await option(page, '按圈子筛选', circle.name)
  await option(page, '按作者筛选', '整理测试')
  await option(page, '按内容类型筛选', '共同回忆')
  await page.getByRole('button', { name: /发布开始日期/ }).click()
  await page
    .getByRole('group', { name: '发布开始日期选择器' })
    .getByRole('button', { name: '今天', exact: true })
    .click()
  await page.getByRole('button', { name: /发布结束日期/ }).click()
  await page
    .getByRole('group', { name: '发布结束日期选择器' })
    .getByRole('button', { name: '今天', exact: true })
    .click()
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await page
    .locator('[data-post-id]')
    .getByRole('button', { name: '收藏记录', exact: true })
    .click()
  await page.goto('/saved')
  await page.getByRole('button', { name: '新建收藏夹', exact: true }).click()
  await page.getByLabel('收藏夹名称', { exact: true }).fill('海边旧时光')
  await page.getByRole('button', { name: '保存收藏夹', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '选择收藏夹' })).toContainText('全部收藏')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await option(page, '选择收藏夹', '默认收藏')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await page
    .getByRole('combobox', { name: '移动收藏：海风里的旧照片' })
    .selectOption({ label: '海边旧时光' })
  await expect(page.locator('[data-post-id]')).toHaveCount(0)
  await option(page, '选择收藏夹', '海边旧时光')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await page.getByRole('button', { name: '重命名收藏夹', exact: true }).click()
  await page.getByLabel('收藏夹名称', { exact: true }).fill('海风与我们')
  await page.getByRole('button', { name: '保存收藏夹', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '选择收藏夹' })).toContainText('海风与我们')
  await page.getByLabel('搜索有权限查看的记录').fill('海风')
  await page.getByLabel('搜索有权限查看的记录').press('Enter')
  expect(new URL(page.url()).pathname).toBe('/saved')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await option(page, '收藏排序', '最早发布优先')
  await expect(page.getByRole('region', { name: '记录列表' })).toHaveAttribute('aria-busy', 'false')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await noOverflow(page)
  await page.screenshot({
    path: '../runtime/content-organization-e2e/desktop-saved.png',
    fullPage: true,
  })
  await page.getByRole('button', { name: '删除收藏夹', exact: true }).click()
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: '删除收藏夹', exact: true })
    .click()
  await expect(page.getByRole('combobox', { name: '选择收藏夹' })).toContainText('默认收藏')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  expect(
    (await (await page.request.get('/api/posts/' + record.id)).json()).post.bookmarkFolderId ??
      null,
  ).toBeNull()
  await page.reload()
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  const violations = (await new AxeBuilder({ page }).include('main').analyze()).violations.filter(
    (item) => ['critical', 'serious'].includes(item.impact ?? ''),
  )
  expect(violations).toEqual([])
  expect(errors).toEqual([])
})

test('手机离线照片说明、拖动排序、草稿发布及大图说明持久化', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 375, height: 812 })
  // 先建立调试会话，离线期间保持连接，避免会话重置 Chromium 的网络模拟。
  const touch = await context.newCDPSession(page)
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await account(page)
  await page.goto('/')
  await page.getByRole('button', { name: '写下今天的故事' }).click()
  let composer = page.getByRole('dialog', { name: '记一件小事' })
  await composer.getByRole('button', { name: '共同记录', exact: true }).click()
  await composer.getByLabel('给这件事起个名字').fill('照片顺序与说明测试')
  await composer
    .getByLabel('从你的视角开始，朋友可以接着补充')
    .fill('照片顺序和说明在离线草稿与发布后都保持一致。')
  await context.setOffline(true)
  await composer
    .getByLabel('从相册选择照片', { exact: true })
    .setInputFiles([resolve('public/images/coast.jpg'), resolve('public/images/mountain.jpg')])
  await expect(composer.locator('.photo-organizer-grid > li')).toHaveCount(2)
  await composer.getByLabel('第1张照片说明', { exact: true }).fill('海边的风')
  await composer.getByLabel('第2张照片说明', { exact: true }).fill('山里的晨光')
  await composer.getByRole('button', { name: '前移第2张照片', exact: true }).click()
  await expect(composer.getByLabel('第1张照片说明', { exact: true })).toHaveValue('山里的晨光')
  await composer
    .getByRole('button', { name: '拖动第1张照片', exact: true })
    .dragTo(composer.locator('.photo-organizer-grid > li').nth(1))
  await expect(composer.getByLabel('第1张照片说明', { exact: true })).toHaveValue('海边的风')
  // 在实际触摸事件链中验证指针捕获，不用鼠标事件冒充手机拖动。
  const handle = composer.getByRole('button', { name: '拖动第1张照片', exact: true })
  await handle.scrollIntoViewIfNeeded()
  const start = await handle.boundingBox()
  const target = await composer.locator('.photo-organizer-image').nth(1).boundingBox()
  expect(start).toBeTruthy()
  expect(target).toBeTruthy()
  const from = { x: start!.x + start!.width / 2, y: start!.y + start!.height / 2 }
  const to = { x: target!.x + target!.width / 2, y: target!.y + target!.height / 2 }
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ ...from, id: 1 }],
  })
  for (let step = 1; step <= 6; step++)
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        {
          x: from.x + ((to.x - from.x) * step) / 6,
          y: from.y + ((to.y - from.y) * step) / 6,
          id: 1,
        },
      ],
    })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(composer.getByLabel('第1张照片说明', { exact: true })).toHaveValue('山里的晨光')
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  await noOverflow(page)
  await page.screenshot({
    path: '../runtime/content-organization-e2e/mobile-photos.png',
    fullPage: true,
  })
  await confirmPhotoReview(composer)
  await composer.getByRole('button', { name: '保存草稿', exact: true }).click()
  await expect(composer).not.toBeVisible()
  await context.setOffline(false)
  await touch.detach()
  await page.goto('/drafts')
  await page.getByRole('button', { name: '恢复并继续写', exact: true }).click()
  composer = page.getByRole('dialog', { name: '记一件小事', exact: true })
  await expect(composer.getByLabel('第1张照片说明', { exact: true })).toHaveValue('山里的晨光')
  await expect(composer.getByLabel('第2张照片说明', { exact: true })).toHaveValue('海边的风')
  await confirmPhotoReview(composer)
  await composer.getByRole('button', { name: '发布记录', exact: true }).click()
  const review = composer.getByRole('region', { name: '发布前检查', exact: true })
  await expect(review).toHaveAttribute('aria-busy', 'false')
  for (const confirmation of await review.getByRole('checkbox').all()) await confirmation.check()
  await composer.getByRole('button', { name: '确认发布', exact: true }).click()
  await expect(composer).not.toBeVisible()
  await page.goto('/')
  const card = page.locator('[data-post-id]').filter({ hasText: '照片顺序与说明测试' })
  await expect(card).toBeVisible()
  const id = await card.getAttribute('data-post-id')
  const detail = (await (await page.request.get('/api/posts/' + id)).json()).post
  expect(detail.images.map((image: { caption: string }) => image.caption)).toEqual([
    '山里的晨光',
    '海边的风',
  ])
  await card.getByRole('button', { name: '查看照片顺序与说明测试的第1张照片', exact: true }).click()
  const viewer = page.getByRole('dialog', { name: '照片大图', exact: true })
  await expect(viewer.getByText('山里的晨光', { exact: true })).toBeVisible()
  await viewer.getByRole('button', { name: /下一张/ }).click()
  await expect(viewer.getByText('海边的风', { exact: true })).toBeVisible()
  await viewer.getByRole('button', { name: '关闭', exact: true }).click()
  await card.locator('.post-more-menu > summary').click()
  await card.getByRole('button', { name: '编辑记录', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '编辑这件小事', exact: true })
  await expect(editor.getByLabel('第1张照片说明', { exact: true })).toHaveValue('山里的晨光')
  await editor.getByLabel('第1张照片说明', { exact: true }).fill('')
  await editor.getByRole('button', { name: '保存修改', exact: true }).click()
  const editReview = editor.getByRole('region', { name: '发布前检查', exact: true })
  await expect(editReview).toHaveAttribute('aria-busy', 'false')
  for (const confirmation of await editReview.getByRole('checkbox').all()) await confirmation.check()
  await editor.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(editor).not.toBeVisible()
  expect((await (await page.request.get('/api/posts/' + id)).json()).post.images[0].caption).toBe(
    '',
  )
  await noOverflow(page)
  expect(errors).toEqual([])
})
