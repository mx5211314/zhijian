import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

async function create(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { headers: { [csrf.headerName]: csrf.token }, data })
  await expect(response).toBeOK()
  return response.json()
}
async function fixture(page: Page) {
  await create(page.request, '/api/auth/register', {
    username: 'images_' + randomUUID().slice(0, 8),
    password: 'Images2026!',
    confirmPassword: 'Images2026!',
    displayName: '看海的朋友',
  })
  const circle = await create(page.request, '/api/circles', {
    name: '图片加载验证',
    description: '',
    coverKey: 'forest',
  })
  const images = []
  for (const name of ['coast', 'forest', 'mountain']) {
    const csrf = await (await page.request.get('/api/auth/csrf')).json()
    const response = await page.request.post('/api/media', {
      headers: { [csrf.headerName]: csrf.token },
      multipart: {
        file: {
          name: name + '.jpg',
          mimeType: 'image/jpeg',
          buffer: readFileSync(resolve('public/images/' + name + '.jpg')),
        },
      },
    })
    await expect(response).toBeOK()
    images.push(await response.json())
  }
  const post = await create(page.request, '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '三张照片的旅行',
    body: '从海边到山间。',
    occurredOn: '2026-08-16',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: images.map((image) => image.id),
  })
  return { circle, post, images }
}

test('列表只请求缩略图，打开大图后预取前后两张并复用，详情使用原图', async ({ page }, info) => {
  const { circle, post, images } = await fixture(page)
  const requests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/media/')) requests.push(request.url())
  })
  await page.goto('/circles/' + circle.id)
  const card = page.locator('.post-card').filter({ hasText: post.title })
  const thumbs = card.locator('.post-images img')
  await expect(thumbs).toHaveCount(3)
  await expect(thumbs.first()).toHaveAttribute('loading', 'eager')
  await expect(thumbs.first()).toHaveAttribute('fetchpriority', 'high')
  await expect(thumbs.nth(1)).toHaveAttribute('loading', 'lazy')
  expect(
    requests
      .filter((url) => images.some((image) => new URL(url).pathname === image.url))
      .every((url) => new URL(url).searchParams.has('width')),
  ).toBe(true)
  await card.getByRole('button', { name: '查看三张照片的旅行的第2张照片', exact: true }).click()
  const viewer = page.getByRole('dialog', { name: '照片大图', exact: true })
  await expect(viewer.getByRole('img', { name: '看海的朋友上传的照片', exact: true })).toBeVisible()
  await expect
    .poll(
      () =>
        requests.filter((url) => new URL(url).pathname === images[0].url && !new URL(url).search)
          .length,
    )
    .toBe(1)
  await expect
    .poll(
      () =>
        requests.filter((url) => new URL(url).pathname === images[2].url && !new URL(url).search)
          .length,
    )
    .toBe(1)
  // 请求已完成，切换才核验实际使用缓存的 object URL。
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          performance.getEntriesByType('resource').filter((entry) => {
            const url = new URL(entry.name)
            return url.pathname.startsWith('/api/media/') && !url.search
          }).length,
      ),
    )
    .toBe(3)
  await viewer.getByRole('button', { name: '下一张', exact: true }).click()
  await expect(
    viewer.getByRole('img', { name: '看海的朋友上传的照片', exact: true }),
  ).toHaveAttribute('src', /^blob:/)
  expect(
    requests.filter((url) => new URL(url).pathname === images[2].url && !new URL(url).search),
  ).toHaveLength(1)
  await viewer.getByRole('button', { name: '回到故事', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整', exact: true })
  await expect(detail.locator('.detail-photos img').first()).toHaveAttribute('src', images[0].url)
  await expect(detail.locator('.detail-photos img').first()).toHaveAttribute(
    'fetchpriority',
    'high',
  )
  await info.attach('image-requests', {
    body: JSON.stringify(requests, null, 2),
    contentType: 'application/json',
  })
})

test('手机、平板、桌面加载不同宽度，相册首图优先且没有横向溢出', async ({
  page,
  browser,
  baseURL,
}, info) => {
  const { circle } = await fixture(page)
  const storageState = await page.context().storageState()
  const results = []
  for (const width of [375, 820, 1440]) {
    const context = await browser.newContext({
      baseURL,
      storageState,
      viewport: { width, height: 1000 },
      deviceScaleFactor: 1,
    })
    try {
      const screen = await context.newPage()
      await screen.goto('/circles/' + circle.id)
      await screen.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true }).click()
      const images = screen.getByRole('list', { name: '圈内照片', exact: true }).locator('img')
      await expect(images).toHaveCount(3)
      await expect(images.first()).toHaveAttribute('fetchpriority', 'high')
      await expect(images.nth(1)).toHaveAttribute('loading', 'lazy')
      await expect
        .poll(() => images.first().evaluate((image) => (image as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0)
      const url = await images.first().evaluate((image) => (image as HTMLImageElement).currentSrc)
      expect(url).toMatch(/[?]width=/)
      const hero = screen.locator('.circle-cover img')
      await expect.poll(() => hero.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
      const heroUrl = await hero.evaluate(image => (image as HTMLImageElement).currentSrc)
      results.push({ viewport: width, requested: Number(new URL(url).searchParams.get('width')), heroWidth: Number(/-(\d+)[.]jpg$/.exec(heroUrl)?.[1]) })
      expect(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      if (width === 375)
        await screen.screenshot({
          path: '../runtime/image-loading-validation-20261127/album-mobile.png',
          fullPage: true,
        })
    } finally {
      await context.close()
    }
  }
  // 相册的两列/三列排版可能落在同一档；大封面应随视口选用不同资源。
  expect(new Set(results.map((result) => result.heroWidth)).size).toBeGreaterThan(1)
  await info.attach('responsive-sizes', {
    body: JSON.stringify(results),
    contentType: 'application/json',
  })
})

test('上传压缩、八种 EXIF 方向和 ImageBitmap 解码回退均产生正确尺寸', async ({ page }, info) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/lib/image-upload.ts'
    const { prepareImageUpload } = await import(/* @vite-ignore */ path)
    const canvas = document.createElement('canvas')
    canvas.width = 100
    canvas.height = 60
    canvas.getContext('2d')!.fillRect(0, 0, 50, 60)
    const jpeg = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!), 'image/jpeg'),
    )
    const bytes = new Uint8Array(await jpeg.arrayBuffer())
    const orientation = async (value: number) => {
      const exif = new Uint8Array([
        255,
        225,
        0,
        34,
        69,
        120,
        105,
        102,
        0,
        0,
        73,
        73,
        42,
        0,
        8,
        0,
        0,
        0,
        1,
        0,
        18,
        1,
        3,
        0,
        1,
        0,
        0,
        0,
        value,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
      ])
      const file = await prepareImageUpload(
        new File([bytes.subarray(0, 2), exif, bytes.subarray(2)], 'direction.jpg'),
      )
      const image = new Image()
      const url = URL.createObjectURL(file)
      image.src = url
      try {
        await image.decode()
        return [image.naturalWidth, image.naturalHeight]
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    const directions = []
    for (let value = 1; value <= 8; value++) directions.push(await orientation(value))
    const original = window.createImageBitmap
    let fallback
    try {
      window.createImageBitmap = async () => {
        throw new Error('模拟不支持')
      }
      fallback = await orientation(6)
    } finally {
      window.createImageBitmap = original
    }
    canvas.width = 4000
    canvas.height = 3000
    const large = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!), 'image/jpeg'),
    )
    const compressed = await prepareImageUpload(
      new File([large, new Uint8Array(9 * 1024 * 1024)], 'large.jpg'),
    )
    const bitmap = await createImageBitmap(compressed)
    const resized = [bitmap.width, bitmap.height]
    bitmap.close()
    return { directions, fallback, resized, bytes: compressed.size }
  })
  expect(result.directions).toEqual([
    [100, 60],
    [100, 60],
    [100, 60],
    [100, 60],
    [60, 100],
    [60, 100],
    [60, 100],
    [60, 100],
  ])
  expect(result.fallback).toEqual([60, 100])
  expect(result.resized).toEqual([2560, 1920])
  expect(result.bytes).toBeLessThanOrEqual(8 * 1024 * 1024)
  await info.attach('upload-processing', {
    body: JSON.stringify(result),
    contentType: 'application/json',
  })
})
