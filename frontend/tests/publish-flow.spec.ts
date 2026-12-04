import { test, expect, type Page, type Locator } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function openComposer(page: Page) {
  const config = await (await page.request.get('/api/auth/config')).json()
  expect(config.demo).toBe(true)
  await expect
    .poll(
      async () => {
        const csrf = await (await page.request.get('/api/auth/csrf')).json()
        return (
          await page.request.post('/api/auth/login', {
            data: { username: config.username, password: config.password },
            headers: { [csrf.headerName]: csrf.token },
          })
        ).status()
      },
      { intervals: [1000, 2000], timeout: 20000 },
    )
    .toBe(200)
  await page.goto('/')
  const opener = page.getByRole('button', { name: '记一件小事', exact: true })
  if (await opener.isVisible()) await opener.click()
  else await page.getByRole('button', { name: '写下今天的故事', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '记一件小事', exact: true })
  await expect(editor.getByRole('textbox', { name: '今天有什么想留住的？' })).toBeEnabled()
  await editor.locator('.composer-options summary').click()
  return editor
}
async function photos(page: Page, editor: Locator) {
  const buffers = await page.evaluate(() =>
    ['#375c41', '#b37548'].map((color) => {
      const canvas = document.createElement('canvas')
      canvas.width = 40
      canvas.height = 28
      canvas.getContext('2d')!.fillStyle = color
      canvas.getContext('2d')!.fillRect(0, 0, 40, 28)
      return canvas.toDataURL('image/png').split(',')[1]!
    }),
  )
  await editor.getByLabel('从相册选择照片', { exact: true }).setInputFiles(
    buffers.map((buffer, index) => ({
      name: '照片' + index + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(buffer, 'base64'),
    })),
  )
  await expect(editor.locator('[data-organizer-photo]')).toHaveCount(2)
  await expect(editor.getByRole('button', { name: '检查照片导入预览', exact: true })).toBeEnabled()
}
async function confirmPhotos(editor: Locator) {
  await editor.getByRole('button', { name: '检查照片导入预览', exact: true }).click()
  const preview = editor.getByRole('region', { name: '照片导入预览' })
  for (const box of await preview.getByRole('checkbox').all()) await box.check()
  await preview.getByRole('button', { name: '确认照片预览', exact: true }).click()
}
async function visibleFooter(editor: Locator) {
  const bounds = await editor.locator('.composer-actions').evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return {
      top: rect.top,
      bottom: rect.bottom,
      viewport: window.visualViewport?.height ?? innerHeight,
    }
  })
  expect(bounds.top).toBeGreaterThanOrEqual(0)
  expect(bounds.bottom).toBeLessThanOrEqual(bounds.viewport + 1)
}

test('手机底部面板包含独立入口，长表单和键盘视口下发布栏始终可见', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  const editor = await openComposer(page)
  const entries = editor.getByRole('navigation', { name: '选择记录方式' })
  for (const name of ['拍照', '相册'])
    await expect(entries.getByRole('button', { name, exact: true })).toBeVisible()
  await expect(entries.getByRole('button', { name: '文字记录', exact: true })).toHaveCount(0)
  await expect(editor.getByLabel('拍摄照片', { exact: true })).toHaveAttribute(
    'capture',
    'environment',
  )
  await expect(editor.getByLabel('拍摄照片', { exact: true })).not.toHaveAttribute('multiple')
  await expect(editor.getByLabel('从相册选择照片', { exact: true })).not.toHaveAttribute('capture')
  await expect(editor.getByLabel('从相册选择照片', { exact: true })).toHaveAttribute('multiple', '')
  const cameraChooser = page.waitForEvent('filechooser')
  await entries.getByRole('button', { name: '拍照', exact: true }).click()
  expect(await (await cameraChooser).element().getAttribute('capture')).toBe('environment')
  const albumChooser = page.waitForEvent('filechooser')
  await entries.getByRole('button', { name: '相册', exact: true }).click()
  expect((await albumChooser).isMultiple()).toBe(true)
  await visibleFooter(editor)
  const body = editor.getByRole('textbox', { name: '今天有什么想留住的？' })
  await body.click()
  await expect(body).toBeFocused()
  await editor.getByRole('button', { name: '日期、地点与链接', exact: true }).click()
  await editor.locator('.composer-scroll').evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await visibleFooter(editor)
  await page.setViewportSize({ width: 320, height: 360 })
  await body.focus()
  await expect
    .poll(async () =>
      body.evaluate((element) => {
        const rect = element.getBoundingClientRect()
        const area = element.closest('.composer-scroll')!.getBoundingClientRect()
        return rect.top >= area.top - 1 && rect.bottom <= area.bottom + 1
      }),
    )
    .toBe(true)
  await visibleFooter(editor)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: '../runtime/publish-flow-e2e/mobile-keyboard.png' })
})

test('手机照片拖动即时排序，并将顺序及说明保存在云端草稿', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  try {
    const editor = await openComposer(page)
    const title = '手机照片排序-' + randomUUID().slice(0, 8)
    await editor.getByRole('textbox', { name: '标题（可以不写）' }).fill(title)
    await editor
      .getByRole('textbox', { name: '今天有什么想留住的？' })
      .fill('先排好照片，再记下今天。')
    await photos(page, editor)
    for (const summary of await editor.locator('.photo-caption-editor > summary').all()) await summary.click()
    await editor.getByRole('button', { name: '调整顺序', exact: true }).click()
    await editor.getByLabel('第1张照片说明', { exact: true }).fill('绿叶')
    await editor.getByLabel('第2张照片说明', { exact: true }).fill('秋日')
    const handle = editor.getByRole('button', { name: '拖动第1张照片', exact: true })
    await handle.scrollIntoViewIfNeeded()
    const first = await handle.boundingBox()
    const second = await editor.locator('.photo-organizer-image').nth(1).boundingBox()
    expect(first).toBeTruthy()
    expect(second).toBeTruthy()
    const cdp = await context.newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: first!.x + first!.width / 2, y: first!.y + first!.height / 2 }],
    })
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: second!.x + second!.width / 2, y: second!.y + second!.height / 2 }],
    })
    await expect(editor.getByLabel('第1张照片说明', { exact: true })).toHaveValue('秋日')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await confirmPhotos(editor)
    await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
    await expect(editor).not.toBeVisible()
    const drafts = await (await page.request.get('/api/drafts')).json()
    const saved = drafts.find((item: { title: string }) => item.title === title)
    expect(saved.images.map((image: { caption: string }) => image.caption)).toEqual([
      '秋日',
      '绿叶',
    ])
  } finally {
    await context.close()
  }
})

test('桌面照片拖放和前后移动保持说明与云端顺序一致', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const editor = await openComposer(page)
  const title = '桌面照片排序-' + randomUUID().slice(0, 8)
  await editor.getByRole('textbox', { name: '标题（可以不写）' }).fill(title)
  await editor.getByRole('textbox', { name: '今天有什么想留住的？' }).fill('桌面整理照片。')
  await photos(page, editor)
  for (const summary of await editor.locator('.photo-caption-editor > summary').all()) await summary.click()
  await editor.getByRole('button', { name: '调整顺序', exact: true }).click()
  await editor.getByLabel('第1张照片说明', { exact: true }).fill('第一张')
  await editor.getByLabel('第2张照片说明', { exact: true }).fill('第二张')
  await editor.getByRole('button', { name: '前移第2张照片', exact: true }).click()
  await expect(editor.getByLabel('第1张照片说明', { exact: true })).toHaveValue('第二张')
  await editor.getByRole('button', { name: '拖动第1张照片', exact: true })
    .dragTo(editor.locator('.photo-organizer-grid > li').nth(1))
  await expect(editor.getByLabel('第1张照片说明', { exact: true })).toHaveValue('第一张')
  await confirmPhotos(editor)
  await visibleFooter(editor)
  await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
  await expect(editor).not.toBeVisible()
  const drafts = await (await page.request.get('/api/drafts')).json()
  const saved = drafts.find((item: { title: string }) => item.title === title)
  expect(saved.images.map((image: { caption: string }) => image.caption)).toEqual(['第一张', '第二张'])
})

test('慢上传期间继续编辑标题正文，发布及刷新后保留最新文字', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const editor = await openComposer(page)
  const title = '上传中继续写-' + randomUUID().slice(0, 8)
  const titleInput = editor.getByRole('textbox', { name: '标题（可以不写）' })
  const bodyInput = editor.getByRole('textbox', { name: '今天有什么想留住的？' })
  await titleInput.fill(title)
  await bodyInput.fill('上传前的正文')
  await photos(page, editor)
  for (const summary of await editor.locator('.photo-caption-editor > summary').all()) await summary.click()
  await editor.getByLabel('第1张照片说明', { exact: true }).fill('第一张')
  await editor.getByLabel('第2张照片说明', { exact: true }).fill('第二张')
  await confirmPhotos(editor)
  let release!: () => void
  let started!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const uploadStarted = new Promise<void>((resolve) => {
    started = resolve
  })
  await page.route('**/api/media', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    started()
    await gate
    await route.continue()
  })
  await editor.getByRole('button', { name: '发布记录', exact: true }).click()
  await uploadStarted
  try {
    await expect(titleInput).toBeEnabled()
    await expect(bodyInput).toBeEnabled()
    await expect(editor.getByRole('button', { name: '关闭', exact: true })).toBeDisabled()
    await titleInput.fill(title + '-最新')
    await bodyInput.fill('这是照片上传过程中继续编辑的最终正文。')
    await page.screenshot({ path: '../runtime/publish-flow-e2e/mobile-upload-edit.png' })
  } finally {
    release()
  }
  await expect(editor).not.toBeVisible()
  await page.reload()
  const response = await page.request.get(
    '/api/posts?scope=mine&search=' + encodeURIComponent(title),
  )
  const saved = (await response.json()).items.find(
    (item: { title: string }) => item.title === title + '-最新',
  )
  expect(saved.body).toBe('这是照片上传过程中继续编辑的最终正文。')
  expect(saved.images.map((image: { caption: string }) => image.caption)).toEqual([
    '第一张',
    '第二张',
  ])
})
