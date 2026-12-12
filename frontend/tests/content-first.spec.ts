import { test, expect, type Page, type Locator } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'

async function write(page: Page, path: string, data: unknown, method = 'POST') {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const response = await page.request.fetch('/api' + path, { method, data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  const body = await response.text()
  return body ? JSON.parse(body) : undefined
}
async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
}
async function titleStyle(title: Locator) {
  return title.evaluate(el => {
    const s = getComputedStyle(el)
    return { font: s.fontFamily, size: s.fontSize, weight: s.fontWeight, line: s.lineHeight, spacing: s.letterSpacing, before: s.marginTop, after: s.marginBottom }
  })
}
async function loadedPhoto(preview: Locator) {
  await expect.poll(() => preview.locator('img').evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
}
async function uploadPhoto(page: Page, input: Locator, preview: Locator) {
  // 竖幅测试照片保证桌面和窄屏都有真实裁切余量。
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 600; canvas.height = 900
    const context = canvas.getContext('2d')!
    const fill = context.createLinearGradient(0, 0, 0, 900)
    fill.addColorStop(0, '#abc7d5'); fill.addColorStop(0.5, '#8ca477'); fill.addColorStop(1, '#405b49')
    context.fillStyle = fill; context.fillRect(0, 0, 600, 900)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  await input.setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') })
  await expect(preview.locator('img')).not.toHaveAttribute('src', /\/images\//)
  await loadedPhoto(preview)
}
async function drag(page: Page, preview: Locator, up = true) {
  await preview.scrollIntoViewIfNeeded()
  await loadedPhoto(preview)
  let previousY = Number.NaN
  // 等待弹窗入场结束，避免向运动中的预览位置发出指针事件。
  await expect.poll(async () => {
    const current = (await preview.boundingBox())!
    const movement = Math.abs(current.y - previousY)
    previousY = current.y
    return movement
  }).toBeLessThan(1)
  const box = (await preview.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + (up ? -45 : 45), { steps: 6 })
  await page.mouse.up()
}
test.beforeEach(async ({ page }) => {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page, '/auth/register', { username: 'quiet_' + randomUUID().replaceAll('-', '').slice(0, 10), displayName: '界面验收', password: 'Quiet2026!safe', confirmPassword: 'Quiet2026!safe' })
})

test('四档宽度只展示真实圈子，零数据说明与紧凑新建入口可操作', async ({ page }, info) => {
  await ready(page, '/circles')
  await expect(page.locator('.circle-list-empty')).toBeVisible()
  await expect(page.locator('.circle-grid')).toHaveCount(0)
  for (const name of ['周末见', '一起散步'])
    await write(page, '/circles', { name, description: '真实的朋友和故事', coverKey: 'forest' })
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await ready(page, '/circles')
    await expect(page.locator('[data-circle-card]')).toHaveCount(2)
    await expect(page.locator('.circle-grid > button')).toHaveCount(0)
    await expect(page.getByText('还有一群特别的人？')).toHaveCount(0)
    const create = page.getByRole('button', { name: '新建圈子', exact: true })
    await expect(create).toHaveCount(1)
    expect((await create.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await noOverflow(page)
    if (width === 390) await page.screenshot({ path: info.outputPath('circles-390.png') })
    await create.click()
    const modal = page.getByRole('dialog', { name: '建一个属于你们的圈子', exact: true })
    await expect(modal).toBeVisible()
    await modal.getByRole('button', { name: '关闭', exact: true }).click()
  }
})

test('圈子列表失败显示重试，不伪装为空数据', async ({ page }) => {
  await page.route('**/api/circles/page*', route => route.fulfill({ status: 503, json: { message: '暂时无法读取圈子' } }))
  await ready(page, '/circles')
  await expect(page.getByRole('button', { name: '重试加载圈子' })).toBeVisible()
  await expect(page.locator('.circle-list-empty')).toBeHidden()
  await page.unroute('**/api/circles/page*')
  await page.getByRole('button', { name: '重试加载圈子' }).click()
  await expect(page.locator('.circle-list-empty')).toBeVisible()
})

test('四档宽度收藏草稿与记录为空时采用无插画轻量说明', async ({ page }) => {
  const circle = await write(page, '/circles', { name: '还没写故事', description: '', coverKey: 'coast' })
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const path of ['/saved', '/drafts', '/circles/' + circle.id]) {
      await ready(page, path)
      const empty = page.locator('.empty-state-quiet').last()
      await expect.poll(() => empty.count()).toBe(1)
      await expect(empty).toBeVisible()
      await expect(empty.locator('.empty-illustration, svg')).toHaveCount(path.includes('/circles/') ? 1 : 0)
      const style = await empty.evaluate(el => { const s = getComputedStyle(el); return { border: s.borderTopWidth, background: s.backgroundColor, height: el.getBoundingClientRect().height } })
      expect(style.border).toBe('0px')
      expect(style.background).toBe('rgba(0, 0, 0, 0)')
      expect(style.height).toBeLessThan(230)
      await noOverflow(page)
    }
  }
})

test('四档宽度功能页标题一致，清单账本同级标题与间距一致', async ({ page }) => {
  const circle = await write(page, '/circles', { name: '标题对照', description: '', coverKey: 'forest' })
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await ready(page, '/circles')
    const expected = await titleStyle(page.locator('h1.page-title'))
    expect(expected.font).toContain('Noto Serif SC')
    expect(expected.size).toBe(width === 1440 ? '40px' : '26px')
    for (const path of ['/relationships', '/drafts', '/memory-books', '/data-export', '/preservation', '/data-migration', '/mood-journals', '/trash', '/help', '/circles/' + circle.id + '/habits', '/circles/' + circle.id + '/memory-calls', '/circles/' + circle.id + '/memory-games']) {
      await ready(page, path)
      const heading = page.locator('h1').filter({ visible: true }).last()
      await expect(heading).toBeVisible()
      expect(await titleStyle(heading), path).toEqual(expected)
      await noOverflow(page)
    }
    await ready(page, '/circles/' + circle.id + '?tab=checklists')
    const checklist = page.getByRole('heading', { name: '我们想做的事', exact: true })
    await expect(checklist).toBeVisible()
    const feature = await titleStyle(checklist)
    expect(feature.size).toBe(width > 640 ? '22px' : '20px')
    await ready(page, '/circles/' + circle.id + '?tab=ledgers')
    const ledger = page.getByRole('heading', { name: '聚会与旅行账本', exact: true })
    await expect(ledger).toBeVisible()
    expect(await titleStyle(ledger)).toEqual(feature)
    await noOverflow(page)
  }
})

test('四档封面无可见百分比，鼠标与键盘调整后圈子保存刷新一致', async ({ page }) => {
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await ready(page, '/circles')
    await page.getByRole('button', { name: '新建圈子', exact: true }).click()
    const modal = page.getByRole('dialog', { name: '建一个属于你们的圈子', exact: true })
    await modal.locator('.create-circle-appearance > summary').click()
    const slider = modal.getByRole('slider', { name: '调整封面显示位置', exact: true })
    await uploadPhoto(page, modal.getByLabel('上传圈子封面照片', { exact: true }), modal.getByTestId('circle-cover-preview'))
    await expect(slider).toBeEnabled()
    await expect(modal.getByText(/d+%/)).toHaveCount(0)
    await expect(modal.getByText('拖动调整位置', { exact: false })).toBeVisible()
    await slider.focus()
    await slider.press('ArrowRight')
    await expect(slider).toHaveValue('51')
    expect((await slider.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await drag(page, modal.getByTestId('circle-cover-preview'))
    expect(Number(await slider.inputValue())).toBeGreaterThan(51)
    await expect(slider).toHaveAttribute('aria-valuetext', /显示照片[上中下]部/)
    await noOverflow(page)
    if (width === 390) {
      const position = Number(await slider.inputValue())
      await modal.getByLabel('圈子名字', { exact: true }).fill('拖动保存后的圈子')
      await modal.getByRole('button', { name: '创建圈子', exact: true }).click()
      await expect(modal).toBeHidden()
      await page.reload()
      const circles = await (await page.request.get('/api/circles')).json()
      expect(circles.find((c: { name: string }) => c.name === '拖动保存后的圈子').coverPosition).toBe(position)
    } else await modal.getByRole('button', { name: '关闭', exact: true }).click()
  }
})

test('个人封面拖动保存刷新后位置一致，取消保留既有封面', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await ready(page, '/profile')
  await page.getByRole('button', { name: '更换封面', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '给自己的空间换张封面', exact: true })
  const slider = modal.getByRole('slider', { name: '调整个人封面显示位置', exact: true })
  await uploadPhoto(page, modal.getByLabel('选择个人封面照片', { exact: true }), modal.getByTestId('personal-cover-preview'))
  await expect(slider).toBeEnabled()
  await expect(modal.getByText(/d+%/)).toHaveCount(0)
  await drag(page, modal.getByTestId('personal-cover-preview'))
  const position = Number(await slider.inputValue())
  expect(position).toBeGreaterThan(50)
  await page.screenshot({ path: info.outputPath('cover-390.png') })
  await modal.getByRole('button', { name: '保存封面', exact: true }).click()
  await expect(modal).toBeHidden()
  await page.reload()
  expect((await (await page.request.get('/api/auth/me')).json()).profileCoverPosition).toBe(position)
  await page.getByRole('button', { name: '更换封面', exact: true }).click()
  await expect(slider).toHaveValue(String(position))
  await slider.focus()
  await slider.press('ArrowLeft')
  await modal.getByRole('button', { name: '取消', exact: true }).click()
  await page.getByRole('button', { name: '放弃修改', exact: true }).click()
  await expect(modal).toBeHidden()
  expect((await (await page.request.get('/api/auth/me')).json()).profileCoverPosition).toBe(position)
})

test('真实触摸上下拖动两种封面，取消触摸后停止调整', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  const touch = await page.context().newCDPSession(page)
  for (const personal of [false, true]) {
    await ready(page, personal ? '/profile' : '/circles')
    await page.getByRole('button', { name: personal ? '更换封面' : '新建圈子', exact: true }).click()
    const modal = page.getByRole('dialog', { name: personal ? '给自己的空间换张封面' : '建一个属于你们的圈子', exact: true })
    if (!personal) await modal.locator('.create-circle-appearance > summary').click()
    const preview = modal.getByTestId(personal ? 'personal-cover-preview' : 'circle-cover-preview')
    const slider = modal.getByRole('slider')
    await uploadPhoto(page, modal.getByLabel(personal ? '选择个人封面照片' : '上传圈子封面照片', { exact: true }), preview)
    await expect(slider).toBeEnabled()
    await preview.scrollIntoViewIfNeeded()
    await loadedPhoto(preview)
    const box = (await preview.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 40 }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    expect(Number(await slider.inputValue())).toBeGreaterThan(50)
    await expect(preview).not.toHaveClass(/is-dragging/)
    const position = Number(await slider.inputValue())
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y - 40 }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 60 }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    expect(Number(await slider.inputValue())).toBeLessThan(position)
    await expect(modal).toBeVisible()
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    await expect(preview).not.toHaveClass(/is-dragging/)
    await ready(page, '/circles')
  }
  await touch.detach()
})

test('新建弹窗键盘滑杆可访问且无严重无障碍问题', async ({ page }) => {
  await ready(page, '/circles')
  await page.getByRole('button', { name: '新建圈子', exact: true }).click()
  await page.locator('.create-circle-appearance > summary').click()
  const slider = page.getByRole('slider', { name: '调整封面显示位置', exact: true })
  await slider.focus()
  await slider.press('Home')
  await expect(slider).toHaveValue('0')
  await expect(slider).toHaveAttribute('aria-valuetext', '显示照片上部')
  await slider.press('End')
  await expect(slider).toHaveValue('100')
  const axe = await new AxeBuilder({ page }).include('dialog[open]').analyze()
  expect(axe.violations.filter(v => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([])
})
