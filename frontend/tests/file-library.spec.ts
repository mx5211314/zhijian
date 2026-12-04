import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { LibraryFile } from '../src/lib/file-library'
async function write(
  request: APIRequestContext,
  method: 'post' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function circle(request: APIRequestContext) {
  const result = await write(request, 'post', '/api/circles', {
    name: '文件验收 ' + randomUUID().slice(0, 6),
    description: '',
    coverKey: 'forest',
  })
  await expect(result).toBeOK()
  return (await result.json()).id as number
}
const file = (name = '行程.txt', text = '初版集合时间：09:00') => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(text),
})
async function upload(
  request: APIRequestContext,
  circleId: number,
  title = '周末安排',
  extra = {},
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const result = await request.post(`/api/circles/${circleId}/files`, {
    headers: { [csrf.headerName]: csrf.token },
    multipart: {
      file: file(),
      title,
      category: 'ITINERARY',
      description: '出发前看这份',
      note: '最初安排',
      requestKey: randomUUID(),
      ...extra,
    },
  })
  await expect(result).toBeOK()
  return (await result.json()) as LibraryFile
}
async function open(page: Page, id: number) {
  await page.goto(`/circles/${id}?tab=files`)
  await expect(page.getByRole('heading', { name: '圈内文件资料库' })).toBeVisible()
}
test.beforeEach(async ({ page }) => {
  const suffix = randomUUID().replaceAll('-', '').slice(0, 14)
  const registration = await write(page.request, 'post', '/api/auth/register', {
    username: 'files_' + suffix,
    password: 'Between2026!',
    confirmPassword: 'Between2026!',
    displayName: '文件验收',
  })
  await expect(registration).toBeOK()
})
test('上传分类、新版说明、旧版下载与刷新保持最新版本', async ({ page }) => {
  const id = await circle(page.request)
  await page.goto(`/circles/${id}`)
  await page.locator('.circle-tools-menu > summary').click()
  await page.getByRole('button', { name: '文件资料', exact: true }).click()
  await expect(page).toHaveURL(
    (url) => url.pathname === `/circles/${id}` && url.searchParams.get('tab') === 'files',
  )
  await expect(page.getByRole('heading', { name: '圈内文件资料库' })).toBeVisible()
  await page.getByRole('button', { name: '上传文件', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '保存一份文件' })
  await editor.getByLabel('选择文件', { exact: true }).setInputFiles(file())
  await editor.getByLabel('文件标题').fill('周末去海边的安排')
  await selectOption(editor.getByLabel('文件分类'), 'ITINERARY')
  await editor.getByLabel('资料说明（可选）').fill('大家出发前一起看')
  await editor.getByLabel('首版说明（可选）').fill('第一份行程')
  await editor.getByRole('button', { name: '保存文件', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '文件详情与版本' })
  await expect(detail).toContainText('v1 最新版')
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(page.locator('.library-card')).not.toContainText('v1')
  await expect(page.locator('.library-card')).not.toContainText('最新')
  await page.locator('.library-card').click()
  await detail.getByRole('button', { name: '上传新版', exact: true }).click()
  const version = page.getByRole('dialog', { name: '上传新版文件' })
  await version
    .getByLabel('选择新版文件')
    .setInputFiles(file('行程第二版.txt', '新版集合时间：10:00'))
  await version.getByLabel('本次更新说明').fill('集合时间从九点改为十点')
  await version.getByRole('button', { name: '保存新版', exact: true }).click()
  await expect(detail).toContainText('v2 最新版')
  await expect(detail.locator('.library-history>li')).toHaveCount(2)
  await expect(detail.locator('.library-history>li').first()).toContainText(
    '集合时间从九点改为十点',
  )
  const pendingDownload = page.waitForEvent('download')
  await detail.getByRole('button', { name: '下载 v1', exact: true }).click()
  const download = await pendingDownload
  expect(download.suggestedFilename()).toBe('行程.txt')
  expect((await readFile((await download.path())!)).toString('utf8')).toContain('09:00')
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await page.reload()
  await expect(page.locator('.library-card')).toContainText('已更新 · 第 2 版')
  await expect(page.locator('.library-card')).not.toContainText('v2 · 最新')
  await page.getByRole('button', { name: '攻略', exact: true }).click()
  await expect(page.locator('.library-card')).toHaveCount(0)
  await page.getByRole('button', { name: '行程', exact: true }).click()
  await expect(page.locator('.library-card')).toHaveCount(1)
})
test('可关联圈内记录和活动，并从两处详情读取附件', async ({ page }) => {
  const id = await circle(page.request)
  const result = await write(page.request, 'post', '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: id,
    title: '我们的海边回忆',
    body: '那天一起看海。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await expect(result).toBeOK()
  const post = await result.json()
  const starts = Math.floor(Date.now() / 60000) * 60000 + 86400000
  const response = await write(page.request, 'post', `/api/circles/${id}/activities`, {
    title: '周末去看海',
    description: '',
    startsAt: new Date(starts).toISOString(),
    endsAt: new Date(starts + 3600000).toISOString(),
    location: '海边',
    requestKey: randomUUID(),
  })
  await expect(response).toBeOK()
  const activity = await response.json()
  await open(page, id)
  await page.getByRole('button', { name: '上传文件', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '保存一份文件' })
  await editor.getByLabel('选择文件', { exact: true }).setInputFiles(file('海边攻略.txt'))
  await editor.getByLabel('文件标题').fill('海边攻略')
  await selectOption(editor.getByLabel('文件分类'), 'GUIDE')
  await editor.getByRole('button', { name: '选择圈内记录', exact: true }).click()
  await editor.getByRole('button', { name: '我们的海边回忆', exact: true }).click()
  await editor.getByRole('button', { name: '选择圈内活动', exact: true }).click()
  await editor.getByRole('button', { name: '周末去看海', exact: true }).click()
  await editor.getByRole('button', { name: '保存文件', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '文件详情与版本' })
  await detail.getByRole('button', { name: '查看记录：我们的海边回忆', exact: true }).click()
  const record = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await expect(record.getByRole('region', { name: '关联文件资料' })).toContainText('海边攻略')
  await record.getByRole('button', { name: '关闭', exact: true }).click()
  await page.goto(`/circles/${id}?tab=activities&activity=${activity.id}`)
  const modal = page.getByRole('dialog', { name: '这次见面' })
  await expect(modal.getByRole('region', { name: '关联文件资料' })).toContainText('海边攻略')
  const list = await (await page.request.get(`/api/circles/${id}/files?postId=${post.id}`)).json()
  expect(list.items).toHaveLength(1)
})
test('已有文件可整理分类、取消关联和移除，删除后全部版本不可下载', async ({ page }) => {
  const id = await circle(page.request)
  const response = await write(page.request, 'post', '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: id,
    title: '待解除关联的回忆',
    body: '整理资料后解除关联。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await expect(response).toBeOK()
  const post = await response.json()
  const uploaded = await upload(page.request, id, '周末安排', { postId: post.id })
  await open(page, id)
  await page.locator('.library-card').click()
  const detail = page.getByRole('dialog', { name: '文件详情与版本' })
  await detail.getByRole('button', { name: '整理资料' }).click()
  const editor = page.getByRole('dialog', { name: '整理文件资料' })
  await editor.getByLabel('文件标题').fill('收好的票据')
  await selectOption(editor.getByLabel('文件分类'), 'RECEIPT')
  await editor.getByRole('button', { name: '取消关联记录', exact: true }).click()
  await editor.getByRole('button', { name: '保存整理' }).click()
  await expect(detail).toContainText('收好的票据')
  await expect(detail).toContainText('票据')
  await expect(detail.getByRole('button', { name: '查看记录：待解除关联的回忆' })).toHaveCount(0)
  const related = await page.request.get(`/api/circles/${id}/files?postId=${post.id}`)
  await expect(related).toBeOK()
  expect((await related.json()).items).toHaveLength(0)
  await detail.getByRole('button', { name: '上传新版', exact: true }).click()
  const version = page.getByRole('dialog', { name: '上传新版文件' })
  await version.getByLabel('选择新版文件').setInputFiles(file('票据第二版.txt', '补充票据信息'))
  await version.getByLabel('本次更新说明').fill('补充票据信息')
  await version.getByRole('button', { name: '保存新版', exact: true }).click()
  await expect(detail.locator('.library-history>li')).toHaveCount(2)
  await detail.getByRole('button', { name: '移除文件', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '移除这份文件？' })
    .getByRole('button', { name: '移除文件', exact: true })
    .click()
  await expect(page.locator('.library-card')).toHaveCount(0)
  for (const query of ['', '?version=1', '?version=2']) {
    expect(
      (await page.request.get(`/api/circles/${id}/files/${uploaded.id}/download${query}`)).status(),
    ).toBe(404)
  }
})
test('320 和 390 像素布局无横向溢出，基础无障碍检查通过', async ({ page }) => {
  const id = await circle(page.request)
  await upload(page.request, id, '很长的资料标题'.repeat(12))
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await open(page, id)
    await expect(page.locator('.library-card')).toHaveCount(1)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.locator('.library-card').click()
    await expect(page.getByRole('dialog', { name: '文件详情与版本' })).toBeVisible()
    expect(
      await page
        .getByRole('dialog', { name: '文件详情与版本' })
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true)
    await page
      .getByRole('dialog', { name: '文件详情与版本' })
      .getByRole('button', { name: '关闭', exact: true })
      .click()
  }
  const accessibility = await new AxeBuilder({ page })
    .include('.circle-files')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(accessibility.violations).toEqual([])
  await page.screenshot({
    path: '../runtime/file-library-validation-20261126/files-mobile.png',
    fullPage: true,
  })
})
