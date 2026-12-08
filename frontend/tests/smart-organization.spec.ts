import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { smartExif } from './fixtures/smart-photo'
import { confirmPhotoReview } from './helpers/photo-review'

async function account(page: Page) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const response = await page.request.post('/api/auth/register', {
    headers: { [csrf.headerName]: csrf.token },
    data: { username: 'smart_' + randomUUID().slice(0, 8), password: 'SmartTest2026!', confirmPassword: 'SmartTest2026!', displayName: '智能整理测试' },
  })
  await expect(response).toBeOK()
}
async function editor(page: Page) {
  await page.goto('/drafts')
  await page.locator('.main-column').getByRole('button', { name: '记一件小事', exact: true }).click()
  const form = page.locator('dialog.composer-modal[open]')
  await expect(form.getByRole('textbox', { name: '今天有什么想留住的？' })).toBeEnabled()
  return form
}
async function image(page: Page, chinese = false, format = 'image/png') {
  return Buffer.from(await page.evaluate(({ chinese, format }) => {
    const canvas = document.createElement('canvas'); canvas.width = 1400; canvas.height = 700
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#111'; ctx.font = 'bold 52px Arial'
    const lines = chinese ? ['菜单 MENU', '米饭 RICE 18.00', '车票 TRAIN TICKET', 'TOTAL 35.00'] : ['TRAIN TICKET', 'SHANGHAI TO HANGZHOU', 'DATE 2001-07-06', 'TOTAL 35.00']
    lines.forEach((line, index) => ctx.fillText(line, 65, 110 + index * 145))
    return Array.from(Uint8Array.from(atob(canvas.toDataURL(format).split(',')[1]!), character => character.charCodeAt(0)))
  }, { chinese, format }))
}

test('拍摄时间地点确认、重复提示、候选摘要保存和四尺寸布局', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await account(page)
  const form = await editor(page)
  const title = '智能整理-' + randomUUID().slice(0, 7), original = '在杭州东站等车。午餐花了 35 元。'
  await form.getByRole('textbox', { name: '标题（可以不写）' }).fill(title)
  await form.getByRole('textbox', { name: '今天有什么想留住的？' }).fill(original)
  const plain = await image(page, false, 'image/jpeg')
  const photo = Buffer.concat([plain.subarray(0, 2), smartExif(), plain.subarray(2)])
  await form.getByLabel('从相册选择照片').setInputFiles([
    { name: '车票照片.jpg', mimeType: 'image/jpeg', buffer: photo },
    { name: '重复照片.jpg', mimeType: 'image/jpeg', buffer: photo },
  ])
  await expect(form).toContainText('已跳过完全相同的照片：重复照片.jpg')
  await expect(form.locator('[data-organizer-photo]')).toHaveCount(1)
  await form.getByRole('button', { name: '智能整理', exact: false }).click()
  const smart = form.getByRole('region', { name: '智能整理', exact: true })
  await expect(smart).toContainText('2001-07-06 12:34:56')
  await expect(smart).toContainText('31.22500, 121.47222')
  expect(await form.getByLabel('地点（自愿填写）', { exact: true }).count()).toBe(0)
  await expect(smart.getByLabel('候选摘要 · 待确认')).toBeVisible()
  await expect(form.getByRole('textbox', { name: '今天有什么想留住的？' })).toHaveValue(original)
  await smart.getByRole('button', { name: '确认采用此拍摄日期' }).click()
  await smart.getByLabel('确认保存的地点').fill('杭州东站')
  await smart.getByRole('button', { name: '确认采用此地点' }).click()
  await expect(form.getByLabel('地点（自愿填写）', { exact: true })).toHaveValue('杭州东站')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 960 })
    await smart.scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    expect(await smart.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    const button = smart.getByRole('button', { name: '确认将摘要加入正文' })
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    if (process.env.SMART_ORGANIZATION_CAPTURE === 'true')
      await smart.screenshot({ path: '../runtime/smart-organization/layout-' + width + '.png' })
  }
  await smart.getByLabel('候选摘要 · 待确认').fill('2001 年在杭州东站等车，午餐 35 元。')
  await smart.getByRole('button', { name: '确认将摘要加入正文' }).click()
  await expect(form.getByRole('textbox', { name: '今天有什么想留住的？' })).toHaveValue(original + String.fromCharCode(10, 10) + '摘要：2001 年在杭州东站等车，午餐 35 元。')
  await confirmPhotoReview(form)
  await form.getByRole('button', { name: '保存草稿', exact: true }).click()
  await expect(form).not.toBeVisible()
  const drafts = await (await page.request.get('/api/drafts')).json()
  const saved = drafts.find((draft: { title: string }) => draft.title === title)
  expect(saved.location).toBe('杭州东站'); expect(saved.occurredOn).toBe('2001-07-06')
  expect(saved.images).toHaveLength(1); expect(saved.body).toContain('摘要：')
  await page.locator('[data-draft-id="' + saved.id + '"]').getByRole('button', { name: '继续写', exact: true }).click()
  await form.getByRole('button', { name: '发布', exact: true }).click()
  const preflight = form.getByRole('region', { name: '发布前检查', exact: true })
  await expect(preflight).toContainText('圈子、正文和图片检查通过')
  for (const checkbox of await preflight.getByRole('checkbox').all()) await checkbox.check()
  await form.getByRole('button', { name: '确认发布', exact: true }).click()
  await expect(form).not.toBeVisible()
  for (const keyword of ['杭州东站', '2001-07-06', '2001年7月6日']) {
    const records = await (await page.request.get('/api/posts?search=' + encodeURIComponent(keyword))).json()
    expect(records.items.some((post: { title: string }) => post.title === title)).toBe(true)
  }
  expect(errors).toEqual([])
})

test('真实中英文 OCR 全部同源、确认前不保存、取消和失败可重试', async ({ page }) => {
  await account(page)
  const form = await editor(page), body = form.getByRole('textbox', { name: '今天有什么想留住的？' })
  await body.fill('保留原文。')
  await form.getByRole('button', { name: '智能整理', exact: false }).click()
  const smart = form.getByRole('region', { name: '智能整理', exact: true })
  if (process.env.SMART_ORGANIZATION_FRONTEND_DIR) {
    const worker = await page.request.get('/ocr/v7/local-worker.js')
    await expect(worker).toBeOK()
    expect(worker.headers()['content-security-policy']).toContain("'wasm-unsafe-eval'")
    const shell = await page.request.get('/')
    expect(shell.headers()['content-security-policy']).not.toContain("'wasm-unsafe-eval'")
    expect((await page.request.get('/ocr/v7/missing.wasm')).status()).toBe(404)
  }
  const external: string[] = []
  page.context().on('request', request => { const url = new URL(request.url()); if (url.protocol.startsWith('http') && url.origin !== 'http://127.0.0.1:5281') external.push(url.href) })
  const file = { name: '菜单与车票.png', mimeType: 'image/png', buffer: await image(page, true) }
  await smart.getByLabel('选择文字照片', { exact: true }).setInputFiles(file)
  const result = smart.getByLabel(/^识别结果 · 待确认/)
  await expect(result).toBeVisible({ timeout: 90000 })
  await expect(result).toHaveValue(/TRAIN|TICKET|TOTAL/)
  await expect(result).toHaveValue(/菜单|米饭|车票/)
  await expect(body).toHaveValue('保留原文。')
  const drafts = await (await page.request.get('/api/drafts')).json()
  for (const draft of drafts) expect(draft.body).not.toContain('照片文字：')
  await result.fill('菜单：米饭 18 元；车票总计 35 元。')
  await smart.getByRole('button', { name: '确认将识别文字加入正文' }).click()
  await expect(body).toHaveValue('保留原文。' + String.fromCharCode(10, 10) + '照片文字：菜单：米饭 18 元；车票总计 35 元。')
  await smart.getByLabel('选择文字照片', { exact: true }).setInputFiles(file)
  await smart.getByRole('button', { name: '取消识别', exact: true }).click()
  await expect(smart).toContainText('已取消文字识别')
  await smart.getByLabel('选择文字照片', { exact: true }).setInputFiles({ name: '损坏.png', mimeType: 'image/png', buffer: Buffer.from('bad') })
  await expect(smart.getByRole('alert')).toContainText('有效')
  await smart.getByLabel('选择文字照片', { exact: true }).setInputFiles(file)
  await expect(result).toBeVisible({ timeout: 90000 })
  expect(external).toEqual([])
})

test.describe('320px 触屏确认边界', () => {
  test.use({ viewport: { width: 320, height: 960 }, isMobile: true, hasTouch: true })

  test('候选地点、日期、OCR 与摘要不随草稿保存，摘要可触控丢弃', async ({ page }) => {
    await account(page)
    const form = await editor(page)
    const title = '待确认边界-' + randomUUID().slice(0, 7), original = '这是本人已经填写的正文。'
    await form.getByRole('textbox', { name: '标题（可以不写）' }).fill(title)
    await form.getByRole('textbox', { name: '今天有什么想留住的？' }).fill(original)
    const plain = await image(page, false, 'image/jpeg')
    await form.getByLabel('从相册选择照片').setInputFiles({ name: '未确认线索.jpg', mimeType: 'image/jpeg',
      buffer: Buffer.concat([plain.subarray(0, 2), smartExif(), plain.subarray(2)]) })
    await expect(form.locator('[data-organizer-photo]')).toHaveCount(1)
    await form.getByRole('button', { name: '智能整理', exact: false }).tap()
    const smart = form.getByRole('region', { name: '智能整理', exact: true })
    await expect(smart).toContainText('31.22500, 121.47222')
    await smart.getByLabel('确认保存的地点').fill('尚未确认的地点')
    await smart.getByLabel('候选摘要 · 待确认').fill('尚未确认的摘要')
    await smart.getByLabel('选择文字照片', { exact: true }).setInputFiles({ name: '待确认菜单.png', mimeType: 'image/png', buffer: await image(page, true) })
    await expect(smart.getByLabel(/^识别结果 · 待确认/)).toHaveValue(/菜单|米饭|车票/, { timeout: 90000 })
    await expect(form.getByRole('textbox', { name: '今天有什么想留住的？' })).toHaveValue(original)
    await confirmPhotoReview(form)
    await form.getByRole('button', { name: '保存草稿', exact: true }).tap()
    await expect(form).not.toBeVisible()
    const saved = (await (await page.request.get('/api/drafts')).json()).find((draft: { title: string }) => draft.title === title)
    expect(saved.body).toBe(original)
    expect(saved.location).toBe('')
    expect(saved.occurredOn ?? null).toBeNull()
    expect(saved.images).toHaveLength(1)
    const uploaded = await page.request.get(saved.images[0].url)
    await expect(uploaded).toBeOK()
    expect((await uploaded.body()).includes(Buffer.from('Exif'))).toBe(false)
    await page.locator('[data-draft-id="' + saved.id + '"]').getByRole('button', { name: '继续写', exact: true }).tap()
    await form.getByRole('button', { name: '智能整理', exact: false }).tap()
    await expect(smart.getByLabel(/^识别结果 · 待确认/)).toHaveCount(0)
    await expect(smart.getByLabel('候选摘要 · 待确认')).toBeVisible()
    await smart.getByRole('button', { name: '丢弃摘要', exact: true }).tap()
    await expect(smart.getByLabel('候选摘要 · 待确认')).toHaveCount(0)
    await smart.getByRole('button', { name: '重新生成摘要', exact: true }).tap()
    await expect(smart.getByLabel('候选摘要 · 待确认')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  })
})
