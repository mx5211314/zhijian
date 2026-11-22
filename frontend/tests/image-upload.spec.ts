import { test, expect } from '@playwright/test'

async function openComposer(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.getByRole('button', { name: '记一件小事', exact: true }).last().click()
  return page.getByRole('dialog', { name: '记一件小事', exact: true })
}

test('真实浏览器处理空 MIME、大文件、透明 PNG、GIF、WebP 和 EXIF 方向', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const modulePath = '/src/lib/image-upload.ts'
    const { prepareImageUpload } = await import(/* @vite-ignore */ modulePath)
    const canvas = document.createElement('canvas')
    canvas.width = 100
    canvas.height = 60
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#345940'
    ctx.fillRect(0, 0, 50, 60)
    const blob = (type: string) =>
      new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), type))
    const png = await prepareImageUpload(
      new File([await blob('image/png')], '透明.png', { type: '' }),
    )
    const webp = await prepareImageUpload(
      new File([await blob('image/webp')], '旅行.webp', { type: 'image/webp' }),
    )
    const jpeg = await blob('image/jpeg')
    const big = await prepareImageUpload(
      new File([jpeg, new Uint8Array(9 * 1024 * 1024)], '大照片.jpg', { type: 'image/jpeg' }),
    )
    const gifBytes = Uint8Array.from(
      atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'),
      (c) => c.charCodeAt(0),
    )
    const gif = await prepareImageUpload(new File([gifBytes], '动画.gif', { type: 'image/gif' }))
    // APP1 / TIFF 方向 6（顺时针 90 度），画布输出应成为 60 × 100。
    const exif = new Uint8Array([
      255, 225, 0, 34, 69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 18, 1, 3, 0, 1, 0,
      0, 0, 6, 0, 0, 0, 0, 0, 0, 0,
    ])
    const bytes = new Uint8Array(await jpeg.arrayBuffer())
    const oriented = await prepareImageUpload(
      new File([bytes.subarray(0, 2), exif, bytes.subarray(2)], '方向.jpg'),
    )
    const bitmap = await createImageBitmap(oriented)
    const dimensions = [bitmap.width, bitmap.height]
    bitmap.close()
    return { png: png.type, webp: webp.type, big: big.size, gif: gif.type, dimensions }
  })
  expect(result).toMatchObject({
    png: 'image/png',
    webp: 'image/png',
    gif: 'image/png',
    dimensions: [60, 100],
  })
  expect(result.big).toBeLessThanOrEqual(8 * 1024 * 1024)
})

test('手机上传部分失败保留成功照片，弹窗输入与关闭触摸目标可用', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  const dialog = await openComposer(page)
  await expect(dialog.locator('input[type=file]')).toHaveAttribute('accept', /image\/webp/)
  const valid = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 20
    canvas.getContext('2d')!.fillRect(0, 0, 20, 20)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  await dialog.locator('input[type=file]').setInputFiles([
    {
      name: '不允许.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    },
    { name: '好照片.png', mimeType: '', buffer: Buffer.from(valid, 'base64') },
  ])
  await expect(dialog.getByRole('img', { name: '待发布照片' })).toHaveCount(1)
  await expect(dialog.getByRole('alert')).toContainText('不允许.svg')
  await expect(dialog.getByRole('button', { name: '关闭', exact: true })).toBeEnabled()
  expect(
    await dialog
      .getByRole('button', { name: '关闭', exact: true })
      .evaluate((el) => el.getBoundingClientRect().width),
  ).toBeGreaterThanOrEqual(44)
  await expect(dialog.locator('textarea')).toHaveCSS('font-size', '16px')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.setViewportSize({ width: 320, height: 480 })
  await dialog.locator('textarea').fill('保留照片，稍后继续。')
  await dialog.getByRole('button', { name: /保存草稿/ }).scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
