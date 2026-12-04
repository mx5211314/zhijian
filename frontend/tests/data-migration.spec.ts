import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { unzipSync, zipSync, strToU8 } from 'fflate'

async function write(request: APIRequestContext, path: string, data: unknown) {
  const token = await (await request.get('/api/auth/csrf')).json()
  return request.post(path, { headers: { [token.headerName]: token.token }, data })
}
async function login(page: Page) {
  await expect(await write(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })).toBeOK()
}
async function circle(page: Page) {
  const response = await write(page.request, '/api/circles', { name: '搬家测试 ' + randomUUID().slice(0, 6), description: '', coverKey: 'forest' })
  await expect(response).toBeOK(); return (await response.json()) as { id: number; name: string }
}
async function image(page: Page, color = '#7a9367') {
  return page.evaluate((color) => {
    const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 80
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = color; ctx.fillRect(0, 0, 120, 80)
    return canvas.toDataURL('image/png').split(',')[1]!
  }, color)
}
async function sourceFiles(page: Page) {
  const bytes = Buffer.from(await image(page), 'base64'), text = '旧手机中保存的真实日记 ' + randomUUID()
  return { text, files: [
    { name: '相册照片.png', mimeType: 'image/png', buffer: bytes },
    { name: '重复照片.png', mimeType: 'image/png', buffer: bytes },
    { name: '旧日记.txt', mimeType: 'text/plain', buffer: Buffer.from(text) },
  ] }
}
async function begin(page: Page, row: { id: number; name: string }, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  await page.goto('/data-migration')
  await selectOption(page.getByRole('combobox', { name: '目标圈子', exact: true }), String(row.id))
  await page.getByLabel('选择导入文件', { exact: true }).setInputFiles(files)
  await expect(page.getByRole('heading', { name: /02\s*导入前预览/ })).toBeVisible()
}
async function confirm(page: Page) {
  await page.getByRole('checkbox', { name: /我已核对预览/ }).check()
  await page.getByRole('button', { name: '确认并开始导入', exact: true }).click()
}
test.beforeEach(async ({ page }) => { await login(page) })

test('混合文件先预览，跳过重复，核对照片和记录，刷新后回执仍在', async ({ page }) => {
  const row = await circle(page), source = await sourceFiles(page)
  await begin(page, row, source.files)
  expect((await (await page.request.get('/api/posts', { params: { circleId: row.id } })).json()).items).toHaveLength(0)
  await expect(page.getByText('相同内容将在本批跳过')).toHaveCount(1)
  await confirm(page)
  await expect(page.getByRole('heading', { name: /02\s*导入完成/ })).toBeVisible()
  await expect(page.getByText('3 个源条目 = 2 个成功 + 1 个重复 + 0 个待处理。')).toBeVisible()
  await expect(page.getByText('数量核对一致。')).toBeVisible()
  const records = (await (await page.request.get('/api/posts', { params: { circleId: row.id } })).json()).items
  expect(records).toHaveLength(2); expect(records.reduce((sum: number, p: { images: unknown[] }) => sum + p.images.length, 0)).toBe(1)
  expect(records.some((p: { body: string }) => p.body === source.text)).toBe(true)
  await page.reload(); await page.getByRole('button', { name: '查看结果', exact: true }).first().click()
  await expect(page.getByText('3 个源条目 = 2 个成功 + 1 个重复 + 0 个待处理。')).toBeVisible()
})
test('照片请求失败后保留文字成功进度，刷新重选原文件只处理未完成项', async ({ page }) => {
  const row = await circle(page), source = await sourceFiles(page)
  await begin(page, row, source.files)
  await page.route('**/api/data-migration/jobs/*/items/*/photo', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: '测试网络断开' }) }))
  await confirm(page)
  await expect(page.getByText(/部分条目尚未完成/)).toBeVisible()
  await expect(page.getByText('3 个源条目 = 1 个成功 + 1 个重复 + 1 个待处理。')).toBeVisible()
  await page.unroute('**/api/data-migration/jobs/*/items/*/photo'); await page.reload()
  await page.getByRole('button', { name: '打开续导', exact: true }).first().click()
  await page.getByLabel('重新选择续导文件', { exact: true }).setInputFiles(source.files.slice(0, 1))
  await expect(page.getByText('已匹配 1 张待导入照片，可以继续导入。')).toBeVisible()
  await page.getByRole('button', { name: '继续导入', exact: true }).click()
  await expect(page.getByRole('heading', { name: /02\s*导入完成/ })).toBeVisible()
  expect((await (await page.request.get('/api/posts', { params: { circleId: row.id } })).json()).items).toHaveLength(2)
})
test('提交响应丢失后继续导入不重复发布', async ({ page }) => {
  const row = await circle(page), text = '响应丢失后的唯一正文 ' + randomUUID()
  await begin(page, row, [{ name: '日记.txt', mimeType: 'text/plain', buffer: Buffer.from(text) }])
  await page.route('**/api/data-migration/jobs/*/commit', async (route) => { await route.fetch(); await route.abort('failed') })
  await confirm(page)
  await expect(page.getByRole('heading', { name: /02\s*导入完成/ })).toBeVisible()
  await page.unroute('**/api/data-migration/jobs/*/commit')
  expect((await (await page.request.get('/api/posts', { params: { circleId: row.id } })).json()).items).toHaveLength(1)
})
test('JSON、ZIP、PDF 直接下载，ZIP 可恢复为同一条正文和照片', async ({ page }) => {
  const row = await circle(page), sourceKey = randomUUID(), text = '可回迁的中文正文 ' + randomUUID(), bytes = Buffer.from(await image(page), 'base64')
  const archive = zipSync({ 'records.json': strToU8(JSON.stringify({ records: [{ title: '旧时光', body: text, occurredOn: '2020-08-16', images: [{ path: 'photos/a.png' }] }] })), 'photos/a.png': bytes })
  await begin(page, row, [{ name: sourceKey + '.zip', mimeType: 'application/zip', buffer: Buffer.from(archive) }]); await confirm(page)
  await expect(page.getByRole('heading', { name: /02\s*导入完成/ })).toBeVisible()
  const original = (await (await page.request.get('/api/posts', { params: { circleId: row.id } })).json()).items
  expect(original).toHaveLength(1); expect(original[0].body).toBe(text); expect(original[0].images).toHaveLength(1)
  await page.getByRole('button', { name: '导出数据', exact: true }).click(); await selectOption(page.getByRole('combobox', { name: '导出范围', exact: true }), String(row.id))
  let zipBytes: Buffer | undefined
  for (const format of ['JSON', 'ZIP', 'PDF']) {
    await selectOption(page.getByRole('combobox', { name: '文件格式', exact: true }), format)
    await page.getByRole('button', { name: '核对导出数量', exact: true }).click()
    await page.getByRole('checkbox', { name: '我已核对范围，确认下载自己的数据' }).check()
    const downloading = page.waitForEvent('download'); await page.getByRole('button', { name: '下载 ' + format, exact: true }).click()
    const file = await downloading, data = await readFile((await file.path())!)
    expect(file.suggestedFilename()).toMatch(new RegExp('[.]' + format.toLowerCase() + '$'))
    if (format === 'JSON') { const json = JSON.parse(data.toString()); expect(json.counts).toEqual({ records: 1, photos: 1 }); expect(json.records[0].images[0].data.length).toBeGreaterThan(0) }
    if (format === 'ZIP') { zipBytes = data; const zip = unzipSync(data); expect(Object.keys(zip)).toContain('photos/1.png') }
    if (format === 'PDF') expect(data.subarray(0, 5).toString()).toBe('%PDF-')
  }
  const target = await circle(page)
  await begin(page, target, [{ name: '重新导入.zip', mimeType: 'application/zip', buffer: zipBytes! }]); await confirm(page)
  await expect(page.getByRole('heading', { name: /02\s*导入完成/ })).toBeVisible()
  const copied = (await (await page.request.get('/api/posts', { params: { circleId: target.id } })).json()).items
  expect(copied).toHaveLength(1); expect(copied[0].body).toBe(text); expect(copied[0].images).toHaveLength(1); expect(copied[0].occurredOn).toBe('2020-08-16')
})
test('320、390、430 与 1440px 预览、进度和导出无横向溢出，触摸控件可用', async ({ page }) => {
  const row = await circle(page), source = await sourceFiles(page)
  await begin(page, row, source.files)
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
    const controls = page.locator('.migration-page button:visible, .migration-page select:visible, .migration-page input[type=date]:visible')
    for (const rect of await controls.evaluateAll((elements) => elements.map((e) => ({ h: e.getBoundingClientRect().height, x: e.getBoundingClientRect().left, right: e.getBoundingClientRect().right })))) {
      expect(rect.h).toBeGreaterThanOrEqual(43); expect(rect.x).toBeGreaterThanOrEqual(0); expect(rect.right).toBeLessThanOrEqual(width + 1)
    }
  }
  const results = await new AxeBuilder({ page }).include('.migration-page').withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(results.violations).toEqual([])
  await confirm(page); await expect(page.getByRole('heading', { name: /02\s*导入完成/ })).toBeVisible()
  for (const width of [320, 390, 430, 1440]) { await page.setViewportSize({ width, height: 900 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true) }
  await page.getByRole('button', { name: '导出数据', exact: true }).click()
  for (const width of [320, 390, 430, 1440]) { await page.setViewportSize({ width, height: 900 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true) }
})
