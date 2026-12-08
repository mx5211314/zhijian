import { selectOption } from './helpers/select-option'
import { clickCircleManagement } from './helpers/circle-navigation'
import { confirmPhotoReview } from './helpers/photo-review'
import { approvePending } from './helpers/join-approval'
import { expect, test, type APIRequestContext, type BrowserContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { resolve } from 'node:path'
import type { CirclePhotoPage, PostDetail } from '../src/types'

async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'delete',
  url: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](url, { headers: { [csrf.headerName]: csrf.token }, data })
}

async function login(context: BrowserContext, username: string) {
  const response = await write(context.request, 'post', '/api/auth/login', {
    username,
    password: 'Between2026!',
  })
  expect(response.ok()).toBeTruthy()
}

test('两位朋友共同记录、补图、相册大图回看及退圈隔离', async ({ page, browser }, testInfo) => {
  const title = '两个人的照片 · ' + Date.now()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/circles')
  await page.getByRole('button', { name: '新建圈子', exact: true }).click()
  const creation = page.getByRole('dialog', { name: '建一个属于你们的圈子' })
  await creation.getByLabel('圈子名字').fill('照片与我们的故事')
  await creation.getByLabel('这里会装下什么故事？').fill('同一件事，两个人各自记得的风景。')
  await creation.getByRole('button', { name: '创建圈子', exact: true }).click()
  await expect(page).toHaveURL(/\/circles\/\d+$/)
  const circleId = Number(page.url().split('/').at(-1))
  await page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true }).click()
  await expect(page.getByRole('heading', { name: '相册里还没有照片', exact: true })).toBeVisible()

  await page.getByRole('button', { name: '日常', exact: true }).click()
  await page.getByRole('button', { name: '留下第一段回忆', exact: true }).click()
  const composer = page.getByRole('dialog', { name: '记一件小事' })
  await composer.getByLabel('给这件事起个名字').fill(title)
  await composer.getByLabel('从你的视角开始，朋友可以接着补充').fill('我记得出发时的海风。')
  await composer.getByRole('button', { name: '日期、地点与链接', exact: true }).click()
  await composer.getByLabel('事情发生的日期').fill('2026-08-16')
  await composer.getByLabel('或模糊的时间').fill('那个有海风的下午')
  await composer.getByLabel('地点（自愿填写）').fill('海边步道')
  await composer.getByLabel('从相册选择照片', { exact: true }).setInputFiles(resolve('public/images/coast.jpg'))
  await expect(composer.getByAltText('待发布照片')).toBeVisible()
  await confirmPhotoReview(composer)
  const publication = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      /\/api\/(posts|drafts\/\d+\/publish)$/.test(new URL(r.url()).pathname),
  )
  await composer.getByRole('button', { name: '发布', exact: true }).click()
  const post = await (await publication).json()
  await expect(composer).not.toBeVisible()
  const mainId = post.images[0].id as string

  await clickCircleManagement(page, '邀请朋友')
  const invitation = page.getByRole('dialog', { name: '好朋友，就差你了' })
  const link = await invitation.getByLabel('邀请链接').inputValue()
  await invitation.getByRole('button', { name: '关闭', exact: true }).click()
  const token = link.split('/').at(-1)

  const friend = await browser.newContext({
    baseURL: 'http://127.0.0.1:5174',
    timezoneId: 'America/Los_Angeles',
  })
  try {
    await login(friend, 'xiaolin')
    expect(
      (await write(friend.request, 'post', '/api/invitations/' + token + '/accept')).ok(),
    ).toBeTruthy()
    await approvePending(page.request, friend.request, circleId)
    const friendPage = await friend.newPage()
    friendPage.on('pageerror', (e) => errors.push(e.message))
    await friendPage.goto('/circles/' + circleId)
    await friendPage.getByRole('button', { name: title, exact: true }).click()
    const detail = friendPage.getByRole('dialog', { name: '把回忆，一起写完整' })
    await expect(detail.getByText('事情经过', { exact: true })).toBeVisible()
    await expect(detail.getByRole('time')).toHaveText('2026年8月16日')
    await expect(detail.getByText(/那个有海风的下午/)).toBeVisible()
    await detail.getByLabel('你的补充', { exact: true }).fill('我记得回去时看见的山。')
    await detail
      .locator('input[type=file]')
      .last()
      .setInputFiles(resolve('public/images/mountain.jpg'))
    await expect(detail.getByAltText('准备补充的照片')).toBeVisible()
    await detail.getByRole('button', { name: '补上这一笔', exact: true }).click()
    await expect(
      detail.getByRole('button', { name: '查看补充照片 1，小林上传', exact: true }),
    ).toBeVisible()
    await detail.getByRole('button', { name: '关闭', exact: true }).click()
    await friendPage.reload()
    await friendPage.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true }).click()
    const gallery = friendPage.getByRole('list', { name: '圈内照片', exact: true })
    await expect(gallery.getByRole('listitem')).toHaveCount(2)
    await expect(gallery.getByText('阿寻 上传', { exact: true })).toBeVisible()
    await expect(gallery.getByText('小林 上传', { exact: true })).toBeVisible()
    const data = (await (
      await friend.request.get('/api/circles/' + circleId + '/photos')
    ).json()) as CirclePhotoPage
    const extra = data.items.find((item) => item.contributionId)!
    expect(extra.uploader.displayName).toBe('小林')
    expect((await friend.request.get(extra.url)).status()).toBe(200)

    const selected = gallery.getByRole('button', { name: /小林上传/ })
    await selected.click()
    const viewer = friendPage.getByRole('dialog', { name: '照片大图', exact: true })
    await expect(viewer.getByAltText('小林上传的照片', { exact: true })).toBeVisible()
    await expect(viewer.getByText('朋友补充', { exact: true })).toBeVisible()
    await viewer.press('ArrowRight')
    await expect(viewer.getByAltText('阿寻上传的照片', { exact: true })).toBeVisible()
    await expect(viewer.getByText('2 / 2', { exact: true })).toBeVisible()
    await viewer.getByRole('button', { name: '上一张', exact: true }).click()
    await expect(viewer.getByAltText('小林上传的照片', { exact: true })).toBeVisible()
    await viewer.getByRole('button', { name: '关闭', exact: true }).focus()
    await friendPage.keyboard.press('Shift+Tab')
    await expect(viewer.getByRole('button', { name: '下一张', exact: true })).toBeFocused()
    const audit = await new AxeBuilder({ page: friendPage })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(audit.violations).toEqual([])
    await viewer.press('Escape')
    await expect(viewer).not.toBeVisible()
    await expect(selected).toBeFocused()
    await selected.click()
    await viewer.getByRole('button', { name: '回到故事', exact: true }).click()
    await expect(viewer).not.toBeVisible()
    await expect(detail).toBeVisible()
    await expect(detail.getByText('我记得出发时的海风。', { exact: true })).toBeVisible()
    await expect(detail.getByText('我记得回去时看见的山。', { exact: true })).toBeVisible()
    await detail.getByRole('button', { name: '查看主记录照片 1，阿寻上传', exact: true }).click()
    await expect(viewer.getByAltText('阿寻上传的照片')).toBeVisible()
    await viewer.getByRole('button', { name: '下一张', exact: true }).click()
    await expect(viewer.getByAltText('小林上传的照片')).toBeVisible()
    await viewer.getByRole('button', { name: '回到故事', exact: true }).click()
    await expect(detail).toBeVisible()
    await friendPage.screenshot({ path: testInfo.outputPath('story-detail.png') })
    await detail.getByRole('button', { name: '关闭', exact: true }).click()

    for (const width of [320, 390, 430, 1440]) {
      await friendPage.setViewportSize({ width, height: 844 })
      expect(
        await friendPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBeTruthy()
      await selected.click()
      await expect(viewer.getByAltText('小林上传的照片')).toBeVisible()
      expect(await viewer.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy()
      for (const label of ['上一张', '下一张', '关闭']) {
        const box = await viewer.getByRole('button', { name: label, exact: true }).boundingBox()
        expect(box!.height).toBeGreaterThanOrEqual(44)
        expect(box!.width).toBeGreaterThanOrEqual(44)
      }
      if (width === 390)
        await friendPage.screenshot({ path: testInfo.outputPath('photo-mobile.png') })
      await viewer.press('Escape')
    }

    const me = await (await friend.request.get('/api/auth/me')).json()
    expect(
      (
        await write(friend.request, 'delete', '/api/circles/' + circleId + '/members/' + me.id)
      ).ok(),
    ).toBeTruthy()
    for (const url of [
      '/api/circles/' + circleId + '/photos',
      '/api/posts/' + post.id,
      '/api/media/' + mainId,
      extra.url,
    ]) {
      expect((await friend.request.get(url)).status()).toBe(404)
    }
    // 已打开的相册仍保有旧引用时，也必须在打开大图前重新验证。
    await selected.click()
    await expect(viewer.getByRole('alert')).toHaveText('照片已不可用，或你没有访问权限。')
    await expect(viewer.getByRole('img')).toHaveCount(0)
    await expect(viewer.getByText('小林 上传', { exact: true })).toHaveCount(0)
    await viewer.press('Escape')
    await friendPage.reload()
    await expect(friendPage.getByRole('list', { name: '圈内照片' })).toHaveCount(0)
    expect(errors).toEqual([])
  } finally {
    await friend.close()
  }
})

test('补充照片独立进入相册，删图后旧引用失效且失败可以重试', async ({ page }) => {
  await page.goto('/')
  await page.locator('.quick-composer').getByRole('button', { name: '记一件小事', exact: true }).click()
  const composer = page.getByRole('dialog', { name: '记一件小事' })
  const title = '只有补充带照片 · ' + Date.now()
  await composer.getByRole('button', { name: '共同记录', exact: true }).click()
  // 相册用例明确发布到目标圈子，不依赖异步圈子摘要的加载时机。
  await selectOption(composer.getByLabel('留在哪里'), '1')
  await composer.getByLabel('给这件事起个名字').fill(title)
  await composer
    .getByLabel('从你的视角开始，朋友可以接着补充')
    .fill('主记录没有照片，后来补了一张。')
  const publish = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      /\/api\/(posts|drafts\/\d+\/publish)$/.test(new URL(r.url()).pathname),
  )
  await composer.getByRole('button', { name: '发布', exact: true }).click()
  const post = await (await publish).json()
  await expect(composer).not.toBeVisible()
  await page.getByRole('button', { name: title, exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await detail.getByLabel('你的补充', { exact: true }).fill('补充的图也应该被找到。')
  await detail.locator('input[type=file]').last().setInputFiles(resolve('public/images/forest.jpg'))
  await expect(detail.getByAltText('准备补充的照片')).toBeVisible()
  await detail.getByRole('button', { name: '补上这一笔', exact: true }).click()
  await expect(
    detail.getByRole('button', { name: '查看补充照片 1，阿寻上传', exact: true }),
  ).toBeVisible()
  const data = (await (await page.request.get('/api/posts/' + post.id)).json()) as PostDetail
  const addition = data.contributions[0]!
  await detail.getByRole('button', { name: '关闭', exact: true }).click()

  await page.goto('/circles/' + post.circleId)
  await page.route(
    '**/api/circles/' + post.circleId + '/photos*',
    (route) => route.fulfill({ status: 503, json: { message: '相册暂时无法读取' } }),
    { times: 3 },
  )
  await page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('相册暂时无法读取')
  await page.getByRole('button', { name: '重新加载相册', exact: true }).click()
  const picture = page
    .getByRole('list', { name: '圈内照片' })
    .getByRole('button', { name: new RegExp(title) })
  await expect(picture).toBeVisible()
  await picture.click()
  const viewer = page.getByRole('dialog', { name: '照片大图' })
  await expect(viewer.getByAltText('阿寻上传的照片')).toBeVisible()
  await viewer.press('Escape')
  expect(
    (
      await write(page.request, 'delete', '/api/posts/' + post.id + '/contributions/' + addition.id)
    ).ok(),
  ).toBeTruthy()
  await picture.click()
  await expect(viewer.getByRole('alert')).toHaveText('照片已不可用，或你没有访问权限。')
  await expect(viewer.getByRole('img')).toHaveCount(0)
  expect((await page.request.get('/api/media/' + addition.images[0]!.id)).status()).toBe(404)
  await viewer.press('Escape')
})

test('相册按照片分页，加载更多失败重试保留旧页且不重复', async ({ page }) => {
  await page.goto('/circles')
  // 等路由登录初始化完成，避免 API 造数与 demo 登录轮换 Session 的时机重叠。
  await expect(
    page.getByRole('heading', { name: '不同的我们，都有一席之地。', exact: true }),
  ).toBeVisible()
  const created = await write(page.request, 'post', '/api/circles', {
    name: '照片分页测试',
    description: '',
    coverKey: 'forest',
  })
  expect(created.ok()).toBeTruthy()
  const circle = await created.json()
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 2
    const context = canvas.getContext('2d')!
    context.fillStyle = '#688358'
    context.fillRect(0, 0, 2, 2)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const ids: string[] = []
  for (let i = 0; i < 28; i++) {
    const image = await page.request.post('/api/media', {
      headers: { [csrf.headerName]: csrf.token },
      multipart: {
        file: { name: 'tiny.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') },
      },
    })
    expect(image.ok()).toBeTruthy()
    ids.push((await image.json()).id)
  }
  for (let i = 0; i < ids.length; i += 6) {
    expect(
      (
        await write(page.request, 'post', '/api/posts', {
          kind: 'NOTE',
          visibility: 'CIRCLE',
          circleId: circle.id,
          title: '分组照片 ' + i,
          body: '图片按独立游标分页。',
          timeLabel: '',
          location: '',
          linkUrl: '',
          mediaIds: ids.slice(i, i + 6),
        })
      ).ok(),
    ).toBeTruthy()
  }
  await page.goto('/circles/' + circle.id)
  await page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true }).click()
  const pictures = page.locator('[data-photo-id]')
  await expect(pictures).toHaveCount(24)
  await expect(page.getByText('已加载 24 张照片', { exact: true })).toBeVisible()
  await page.route(
    '**/api/circles/' + circle.id + '/photos?cursor=*',
    (route) => route.fulfill({ status: 503, json: { message: '下一页暂时无法加载' } }),
    { times: 3 },
  )
  await page.getByRole('button', { name: '加载更多照片', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('下一页暂时无法加载')
  await expect(pictures).toHaveCount(24)
  await page.getByRole('button', { name: '重试加载更多', exact: true }).click()
  await expect(pictures).toHaveCount(28)
  await expect(page.getByRole('button', { name: '加载更多照片', exact: true })).toHaveCount(0)
  const loaded = await pictures.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute('data-photo-id')),
  )
  expect(new Set(loaded).size).toBe(28)
  expect(loaded).toEqual(expect.arrayContaining(ids))
})
