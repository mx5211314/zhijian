import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { headers: { [csrf.headerName]: csrf.token }, data })
  await expect(response).toBeOK()
  return response.json()
}
async function upload(request: APIRequestContext) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post('/api/media', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: {
      file: {
        name: 'summer.jpg',
        mimeType: 'image/jpeg',
        buffer: readFileSync(resolve('public/images/coast.jpg')),
      },
    },
  })
  await expect(response).toBeOK()
  return (await response.json()).id as string
}

test('相册按故事月份与标题筛选，补图同归故事，清除与手机大图回看', async ({
  page,
  baseURL,
}, testInfo) => {
  expect(baseURL).toBe('http://127.0.0.1:5174')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  const tag = randomUUID().slice(0, 6)
  await write(page.request, '/api/auth/register', {
    username: 'album_' + tag,
    password: 'AlbumFilters2026!',
    confirmPassword: 'AlbumFilters2026!',
    displayName: '相册筛选测试',
  })
  const circle = await write(page.request, '/api/circles', {
    name: '筛选我们的故事',
    description: '',
    coverKey: 'coast',
  })
  const stories = [
    { title: '夏天的海边 ' + tag, occurredOn: '2018-08-16' },
    { title: '冬天的火锅 ' + tag, occurredOn: '2020-12-01' },
    { title: '还没想起日期 ' + tag, occurredOn: undefined },
  ]
  let summerId = 0
  for (const story of stories) {
    const post = await write(page.request, '/api/posts', {
      kind: 'MEMORY',
      visibility: 'CIRCLE',
      circleId: circle.id,
      ...story,
      body: '按发生日期找回照片，不把新上传当成新故事。',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [await upload(page.request)],
    })
    if (story.occurredOn === '2018-08-16') summerId = post.id
  }
  await write(page.request, '/api/posts/' + summerId + '/contributions', {
    body: '后来补的一张夏天照片。',
    mediaIds: [await upload(page.request)],
  })
  await page.goto('/circles/' + circle.id)
  await page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true }).click()
  const gallery = page.getByRole('list', { name: '圈内照片', exact: true })
  await expect(gallery.getByRole('listitem')).toHaveCount(4)
  await selectOption(page.getByLabel('相册时间范围', { exact: true }), 'month')
  await page.getByLabel('事情发生月份', { exact: true }).fill('2018-08')
  await expect(gallery.getByRole('listitem')).toHaveCount(2)
  await expect(gallery).toContainText(stories[0]!.title)
  await expect(gallery).toContainText('朋友补充')
  await expect(gallery.getByText('2018年8月16日', { exact: true })).toHaveCount(2)
  await page.getByLabel('搜索相册故事', { exact: true }).fill('冬天')
  await page.getByRole('button', { name: '查找故事照片', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: '没有找到符合条件的照片', exact: true }),
  ).toBeVisible()
  await expect(gallery).toHaveCount(0)
  await page.getByLabel('搜索相册故事', { exact: true }).fill('海边')
  await page.getByLabel('搜索相册故事', { exact: true }).press('Enter')
  await expect(gallery.getByRole('listitem')).toHaveCount(2)
  await page.screenshot({ path: testInfo.outputPath('album-filters-desktop.png') })
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const label of ['相册时间范围', '事情发生月份', '搜索相册故事']) {
      expect(
        await page
          .getByLabel(label, { exact: true })
          .evaluate((element) => element.getBoundingClientRect().height),
      ).toBeGreaterThanOrEqual(44)
    }
  }
  await page.screenshot({ path: testInfo.outputPath('album-filters-mobile.png') })
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
  await gallery.getByRole('button').first().click()
  const viewer = page.getByRole('dialog', { name: '照片大图', exact: true })
  await expect(viewer.getByText('1 / 2', { exact: true })).toBeVisible()
  await viewer.getByRole('button', { name: '回到故事', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整', exact: true })
  await expect(detail).toContainText(stories[0]!.title)
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(page.getByLabel('事情发生月份', { exact: true })).toHaveValue('2018-08')
  await expect(page.getByLabel('搜索相册故事', { exact: true })).toHaveValue('海边')
  await page.getByRole('button', { name: '清除筛选', exact: true }).click()
  await expect(gallery.getByRole('listitem')).toHaveCount(4)
  await selectOption(page.getByLabel('相册时间范围', { exact: true }), 'undated')
  await expect(gallery.getByRole('listitem')).toHaveCount(1)
  await expect(gallery).toContainText(stories[2]!.title)
  await page.getByRole('button', { name: '清除筛选', exact: true }).click()
  await expect(gallery.getByRole('listitem')).toHaveCount(4)
})
