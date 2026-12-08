import { test, expect } from '@playwright/test'

async function openComposer(page: import('@playwright/test').Page) {
  await page.goto('/')
  const openButton = page.locator('.quick-composer').getByRole('button', { name: '记一件小事', exact: true })
  await openButton.click()
  return page.getByRole('dialog', { name: '记一件小事', exact: true })
}

function withCaptureDate(jpeg: Buffer, value = '2020:05:06 10:11:12') {
  const text = Buffer.from(value + '\0')
  const tiff = Buffer.alloc(44 + text.length)
  tiff.write('II', 0)
  tiff.writeUInt16LE(42, 2)
  tiff.writeUInt32LE(8, 4)
  tiff.writeUInt16LE(1, 8)
  tiff.writeUInt16LE(0x8769, 10)
  tiff.writeUInt16LE(4, 12)
  tiff.writeUInt32LE(1, 14)
  tiff.writeUInt32LE(26, 18)
  tiff.writeUInt16LE(1, 26)
  tiff.writeUInt16LE(0x9003, 28)
  tiff.writeUInt16LE(2, 30)
  tiff.writeUInt32LE(text.length, 32)
  tiff.writeUInt32LE(44, 36)
  text.copy(tiff, 44)
  const payload = Buffer.concat([Buffer.from('Exif\0\0'), tiff])
  const segment = Buffer.alloc(payload.length + 4)
  segment.set([0xff, 0xe1], 0)
  segment.writeUInt16BE(payload.length + 2, 2)
  payload.copy(segment, 4)
  return Buffer.concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)])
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
  await expect(dialog.getByLabel('从相册选择照片', { exact: true })).toHaveAttribute('accept', /image\/webp/)
  const valid = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 20
    canvas.getContext('2d')!.fillRect(0, 0, 20, 20)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  await dialog.getByLabel('从相册选择照片', { exact: true }).setInputFiles([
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

test('重复照片只暂存一次，导入预览可核对并采用 EXIF 日期', async ({ page }) => {
  const dialog = await openComposer(page)
  const jpeg = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 24
    canvas.getContext('2d')!.fillRect(0, 0, 24, 24)
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((value) => resolve(value!), 'image/jpeg'),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  const duplicate = withCaptureDate(Buffer.from(jpeg))
  const input = dialog.getByLabel('从相册选择照片', { exact: true })
  await input.setInputFiles([
    { name: '旅行.jpg', mimeType: 'image/jpeg', buffer: duplicate },
    { name: '旅行副本.jpg', mimeType: 'image/jpeg', buffer: duplicate },
  ])

  await expect(dialog.getByRole('img', { name: '待发布照片' })).toHaveCount(1)
  await expect(dialog.getByRole('alert')).toContainText('已跳过完全相同的照片：旅行副本.jpg')
  await dialog.getByRole('button', { name: '检查照片导入预览' }).click()
  const preview = dialog.getByRole('region', { name: '照片导入预览' })
  await expect(preview).toContainText('发现拍摄日期：2020-05-06（仅供参考）')
  await preview.getByRole('button', { name: '采用为记录日期' }).click()
  await expect(preview).toContainText('记录日期：2020-05-06')
  await preview.getByRole('checkbox').nth(0).check()
  await preview.getByRole('checkbox').nth(1).check()
  await preview.getByRole('checkbox').nth(2).check()
  await preview.getByRole('button', { name: '确认照片预览' }).click()
  await expect(preview.getByRole('status')).toContainText('照片预览已确认')
})
