import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function create(request: APIRequestContext, path: string, data?: unknown) {
  const response = await write(request, 'post', path, data)
  await expect(response).toBeOK()
  return response.json()
}
async function upload(request: APIRequestContext) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post('/api/media', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: {
      file: {
        name: 'coast.jpg',
        mimeType: 'image/jpeg',
        buffer: readFileSync(resolve('public/images/coast.jpg')),
      },
    },
  })
  await expect(response).toBeOK()
  return (await response.json()).id as string
}
async function openAlbum(page: Page, circleId: number) {
  await page.goto('/circles/' + circleId)
  await page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true }).click()
  return page.getByRole('list', { name: '圈内照片', exact: true })
}
const viewer = (page: Page) => page.getByRole('dialog', { name: '照片大图', exact: true })
async function addNamed(page: Page, name: string, fraction = 0.45) {
  const modal = viewer(page)
  await modal.getByRole('button', { name: '标记人物', exact: true }).click()
  const target = modal.getByRole('button', { name: '在照片上选择人物位置', exact: true })
  const bounds = await target.boundingBox()
  if (!bounds) throw new Error('照片标记区域不可见')
  await target.click({ position: { x: bounds.width * fraction, y: bounds.height * 0.55 } })
  await selectOption(modal.getByLabel('人物标记方式', { exact: true }), 'name')
  await modal.getByLabel('人物称呼', { exact: true }).fill(name)
  await modal.getByRole('button', { name: '保存人物标记', exact: true }).click()
  await expect(modal.getByRole('list', { name: '照片人物清单', exact: true })).toContainText(name)
}

test('大图选点、圈友确认移除、称呼与人物筛选、合照说明和手机显示控制', async ({
  page,
  browser,
  baseURL,
}, info) => {
  const suffix = randomUUID().slice(0, 8)
  await create(page.request, '/api/auth/register', {
    username: 'pep_' + suffix,
    password: 'PhotoPeople2026!',
    confirmPassword: 'PhotoPeople2026!',
    displayName: '拍照的阿寻',
  })
  const circle = await create(page.request, '/api/circles', {
    name: '留住那天的合影',
    description: '多年后还认得彼此',
    coverKey: 'coast',
  })
  const friendContext = await browser.newContext({ baseURL })
  const friend = await friendContext.newPage()
  try {
    const registration = await create(friend.request, '/api/auth/register', {
      username: 'pal_' + suffix,
      password: 'PhotoPeople2026!',
      confirmPassword: 'PhotoPeople2026!',
      displayName: '合照里的小林',
    })
    const member = registration.user
    const invitation = await create(page.request, '/api/circles/' + circle.id + '/invites')
    const application = await create(
      friend.request,
      '/api/invitations/' + invitation.token + '/accept',
      { message: '一起去海边的朋友' },
    )
    await create(
      page.request,
      '/api/circles/' + circle.id + '/join-requests/' + application.id + '/decision',
      { decision: 'APPROVE', note: '' },
    )
    const imageId = await upload(page.request)
    const story = await create(page.request, '/api/posts', {
      kind: 'MEMORY',
      visibility: 'CIRCLE',
      circleId: circle.id,
      title: '2018年的海边合影',
      body: '那天的风比想象中大。',
      occurredOn: '2018-08-16',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [imageId],
      mediaCaptions: { [imageId]: '最喜欢的一张合影' },
    })
    const gallery = await openAlbum(page, circle.id)
    await gallery.getByRole('button').first().click()
    const modal = viewer(page)
    await expect(modal.getByRole('button', { name: '标记人物', exact: true })).toHaveCount(0)
    await expect(
      modal.getByRole('button', { name: '标记人物或添加说明', exact: true }),
    ).toBeVisible()
    await expect(modal.getByRole('button', { name: '上一张', exact: true })).toHaveCount(0)
    await expect(modal.getByRole('button', { name: '下一张', exact: true })).toHaveCount(0)
    await modal.getByRole('button', { name: '标记人物或添加说明', exact: true }).click()
    await expect(modal.getByRole('button', { name: '标记人物', exact: true })).toBeVisible()
    await modal.getByRole('button', { name: '标记人物', exact: true }).click()
    const target = modal.getByRole('button', { name: '在照片上选择人物位置', exact: true })
    await target.focus()
    await target.press('Enter')
    await selectOption(modal.getByLabel('选择被标记的圈友', { exact: true }), String(member.id))
    await modal.getByRole('button', { name: '保存人物标记', exact: true }).click()
    await expect(modal.getByRole('list', { name: '照片人物清单', exact: true })).toContainText(
      '待本人确认',
    )
    await expect(modal.locator('.people-marker-name')).toHaveCount(0)
    await modal.locator('.people-marker').first().click()
    await expect(modal.locator('.people-marker-name')).toHaveText('合照里的小林')
    await modal.locator('.people-marker').first().click()
    await expect(modal.locator('.people-marker-name')).toHaveCount(0)
    await addNamed(page, '小姨')
    await modal.getByRole('button', { name: '写合照说明', exact: true }).click()
    await modal
      .getByLabel('合照说明', { exact: true })
      .fill('左边是一起长大的小林，右边是小姨。刚喊完茄子，大家就被海风逗笑了。')
    await modal.getByRole('button', { name: '保存合照说明', exact: true }).click()
    await expect(modal).toContainText('刚喊完茄子')
    await expect(modal).toContainText('最喜欢的一张合影')
    await page.screenshot({ path: info.outputPath('photo-people-desktop.png') })
    for (const width of [320, 390, 430, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      expect(
        await modal.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
      ).toBe(true)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true)
      const layout = await modal.locator('.people-photo-layer').boundingBox()
      expect(layout?.width).toBeGreaterThan(100)
      await modal.getByRole('button', { name: '隐藏人物标记', exact: true }).click()
      await expect(modal.getByRole('list', { name: '照片人物清单', exact: true })).toHaveCount(0)
      await expect(modal.locator('.people-marker')).toHaveCount(0)
      await modal.getByRole('button', { name: '显示人物标记', exact: true }).click()
      await expect(modal.locator('.people-marker')).toHaveCount(2)
    }
    const report = await new AxeBuilder({ page })
      .include('.photo-viewer')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    expect(report.violations).toEqual([])
    await page.screenshot({ path: info.outputPath('photo-people-mobile.png') })
    await modal.getByRole('button', { name: '关闭', exact: true }).click()
    await selectOption(page.getByLabel('按照片人物筛选', { exact: true }), 'name:小姨')
    await expect(gallery.getByRole('listitem')).toHaveCount(1)
    await selectOption(page.getByLabel('按照片人物筛选', { exact: true }), 'user:' + member.id)
    await expect(gallery.getByRole('listitem')).toHaveCount(1)
    await page.getByRole('button', { name: '清除筛选', exact: true }).click()
    const friendGallery = await openAlbum(friend, circle.id)
    await friend.getByRole('checkbox', { name: '待我确认的人物标记', exact: true }).check()
    await expect(friendGallery.getByRole('listitem')).toHaveCount(1)
    await friendGallery.getByRole('button').first().click()
    await viewer(friend).getByRole('button', { name: '确认我是合照里的小林', exact: true }).click()
    await expect(
      viewer(friend).getByRole('list', { name: '照片人物清单', exact: true }),
    ).toContainText('本人已确认')
    await viewer(friend).getByRole('button', { name: '关闭', exact: true }).click()
    await expect(
      friend.getByRole('heading', { name: '没有找到符合条件的照片', exact: true }),
    ).toBeVisible()
    await friend.getByRole('checkbox', { name: '待我确认的人物标记', exact: true }).uncheck()
    await friendGallery.getByRole('button').first().click()
    await viewer(friend)
      .getByRole('button', { name: '移除合照里的小林的人物标记', exact: true })
      .click()
    await expect(
      viewer(friend).getByRole('list', { name: '照片人物清单', exact: true }),
    ).not.toContainText('合照里的小林')
    const detail = await (await friend.request.get('/api/photos/' + imageId + '/people')).json()
    expect(detail.tags).toHaveLength(1)
    expect(detail.tags[0].name).toBe('小姨')
    expect(detail.story).toContain('刚喊完茄子')
    expect((await friend.request.get('/api/posts/' + story.id)).status()).toBe(200)
  } finally {
    await friendContext.close()
  }
})

test('保存失败保留输入，说明冲突可重载重试，撤销权限后不保留照片与人物', async ({ page }) => {
  await create(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
  const circle = await create(page.request, '/api/circles', {
    name: '人物失败重试 ' + randomUUID().slice(0, 6),
    description: '',
    coverKey: 'forest',
  })
  const imageId = await upload(page.request)
  const story = await create(page.request, '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '仍在这里的朋友',
    body: '用于独立验证。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [imageId],
  })
  const gallery = await openAlbum(page, circle.id)
  await gallery.getByRole('button').first().click()
  const modal = viewer(page)
  await modal.getByRole('button', { name: '标记人物或添加说明', exact: true }).click()
  await modal.getByRole('button', { name: '标记人物', exact: true }).click()
  const target = modal.getByRole('button', { name: '在照片上选择人物位置', exact: true })
  await target.focus()
  await target.press('Enter')
  await selectOption(modal.getByLabel('人物标记方式', { exact: true }), 'name')
  await modal.getByLabel('人物称呼', { exact: true }).fill('老朋友')
  await page.route('**/api/photos/' + imageId + '/people', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: '连接暂时中断' }),
      })
      return
    }
    await route.continue()
  })
  await modal.getByRole('button', { name: '保存人物标记', exact: true }).click()
  await expect(modal.getByRole('alert')).toContainText('连接暂时中断')
  await expect(modal.getByLabel('人物称呼', { exact: true })).toHaveValue('老朋友')
  await page.unroute('**/api/photos/' + imageId + '/people')
  await modal.getByRole('button', { name: '保存人物标记', exact: true }).click()
  await expect(modal.getByRole('list', { name: '照片人物清单', exact: true })).toContainText(
    '老朋友',
  )
  await modal.getByRole('button', { name: '写合照说明', exact: true }).click()
  await modal.getByLabel('合照说明', { exact: true }).fill('我写到一半的回忆')
  await expect(
    await write(page.request, 'put', '/api/photos/' + imageId + '/group-story', {
      story: '另一个窗口保存的回忆',
      revision: 0,
    }),
  ).toBeOK()
  await modal.getByRole('button', { name: '保存合照说明', exact: true }).click()
  await expect(modal.getByRole('alert')).toContainText('合照说明已被更新')
  await expect(modal.getByLabel('合照说明', { exact: true })).toHaveValue('我写到一半的回忆')
  await modal.getByRole('button', { name: '重新载入人物与说明', exact: true }).click()
  await expect(modal.getByLabel('合照说明', { exact: true })).toHaveValue('我写到一半的回忆')
  await modal.getByRole('button', { name: '保存合照说明', exact: true }).click()
  await expect(modal).toContainText('我写到一半的回忆')
  const detail = await (await page.request.get('/api/posts/' + story.id)).json()
  await expect(
    await write(page.request, 'patch', '/api/posts/' + story.id, {
      ...detail.post,
      revision: detail.post.revision,
      mediaIds: [],
      mediaCaptions: {},
    }),
  ).toBeOK()
  await modal.getByRole('button', { name: '标记人物', exact: true }).click()
  await modal.getByRole('button', { name: '在照片上选择人物位置', exact: true }).press('Enter')
  await selectOption(modal.getByLabel('人物标记方式', { exact: true }), 'name')
  await modal.getByLabel('人物称呼', { exact: true }).fill('无权再保存')
  await modal.getByRole('button', { name: '保存人物标记', exact: true }).click()
  await expect(modal.getByRole('alert')).toContainText('照片已不可用')
  await expect(modal.locator('img')).toHaveCount(0)
  await expect(modal.locator('.people-marker')).toHaveCount(0)
})
