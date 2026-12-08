import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import type { HabitDetail } from '../src/lib/common-habits'

async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'patch',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
}
async function login(request: APIRequestContext, username = 'demo') {
  await expect(
    await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' }),
  ).toBeOK()
}
async function circle(request: APIRequestContext) {
  const response = await write(request, 'post', '/api/circles', {
    name: '一起聊聊 ' + randomUUID().slice(0, 6),
    description: '',
    coverKey: 'forest',
  })
  await expect(response).toBeOK()
  return (await response.json()) as { id: number; name: string }
}
async function weekly(request: APIRequestContext, circleId: number) {
  const response = await write(request, 'post', '/api/circles/' + circleId + '/habits/weekly')
  await expect(response).toBeOK()
  return (await response.json()).question as HabitDetail
}
test.beforeAll(async ({ request }) => {
  // 配置接口早于示例数据事务完成；等待示例账号就绪，避免把启动时间当成功能错误。
  await expect
    .poll(
      async () =>
        (
          await write(request, 'post', '/api/auth/login', {
            username: 'demo',
            password: 'Between2026!',
          })
        ).status(),
      { timeout: 15000, intervals: [300, 500, 1000] },
    )
    .toBe(200)
})
test.beforeEach(async ({ page }) => {
  await login(page.request)
})

test('创建圈子首屏、展开外观及矮视口都能操作，只填名字即可创建', async ({ page }, testInfo) => {
  await page.goto('/circles')
  await page.getByRole('button', { name: '创建圈子', exact: true }).first().click()
  const dialog = page.locator('dialog.create-circle-modal[open]')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.create-circle-appearance')).not.toHaveAttribute('open')
  const measurements = []
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    for (const expanded of [false, true]) {
      if (
        (await dialog
          .locator('.create-circle-appearance')
          .evaluate((el) => (el as HTMLDetailsElement).open)) !== expanded
      )
        await dialog.locator('.create-circle-appearance > summary').click()
      await expect(dialog.getByRole('button', { name: '创建圈子', exact: true })).toBeInViewport()
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      measurements.push({
        width,
        expanded,
        footer: await dialog.locator('.create-circle-footer').boundingBox(),
      })
    }
    await page.screenshot({ path: testInfo.outputPath('create-' + width + '.png') })
  }
  await page.setViewportSize({ width: 390, height: 430 })
  await expect(dialog.getByRole('button', { name: '创建圈子', exact: true })).toBeInViewport()
  const scroll = await dialog
    .locator('.create-circle-body')
    .evaluate((el) => ({ height: el.clientHeight, total: el.scrollHeight }))
  expect(scroll.total).toBeGreaterThan(scroll.height)
  await page.setViewportSize({ width: 390, height: 844 })
  const title = '名字就够了 ' + randomUUID().slice(0, 6)
  await dialog.getByLabel('圈子名字', { exact: true }).fill(title)
  await dialog.getByRole('button', { name: '创建圈子', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.locator('.circle-title-copy h1')).toHaveText(title)
  await expect(page.locator('.circle-weekly-question')).toBeVisible()
  await testInfo.attach('create-layouts.json', {
    body: JSON.stringify(measurements),
    contentType: 'application/json',
  })
})

test('创建失败保留名字，取消确认和恢复默认外观正常', async ({ page }) => {
  await page.goto('/circles')
  await page.getByRole('button', { name: '创建圈子', exact: true }).first().click()
  const dialog = page.locator('dialog.create-circle-modal[open]')
  await dialog.getByLabel('圈子名字', { exact: true }).fill('还在想名字')
  await page.route('**/api/circles', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ message: '创建暂时失败' }),
        })
      : route.continue(),
  )
  await dialog.getByRole('button', { name: '创建圈子', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('创建暂时失败')
  await expect(dialog.getByLabel('圈子名字', { exact: true })).toHaveValue('还在想名字')
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '继续填写', exact: true }).click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '放弃创建', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await page.getByRole('button', { name: '创建圈子', exact: true }).first().click()
  await expect(dialog.getByLabel('圈子名字', { exact: true })).toHaveValue('')
  await expect(dialog.locator('.create-circle-appearance')).not.toHaveAttribute('open')
})

test('主页直接回答，默认私密、刷新保留、失败重试与离开保护', async ({ page }) => {
  const c = await circle(page.request)
  await page.goto('/circles/' + c.id)
  const card = page.getByRole('region', { name: '本周聊聊', exact: true })
  await expect(card.getByLabel('仅自己可见', { exact: true })).toBeChecked()
  await card.getByLabel('我的本周回答', { exact: true }).fill('今天又想起了一起走过的小路')
  await page
    .locator('.circle-primary-tabs')
    .getByRole('button', { name: '照片', exact: true })
    .click()
  await page
    .getByRole('alertdialog', { name: '离开前还有未保存的内容' })
    .getByRole('button', { name: '继续编辑', exact: true })
    .click()
  await expect(card.getByLabel('我的本周回答', { exact: true })).toHaveValue(
    '今天又想起了一起走过的小路',
  )
  await page.route('**/api/circles/*/habits/*/entries/*', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ message: '暂时保存不了' }),
    }),
  )
  await card.getByRole('button', { name: '留下这句话', exact: true }).click()
  await expect(card.getByRole('alert')).toContainText('暂时保存不了')
  await expect(card.getByLabel('我的本周回答', { exact: true })).toHaveValue(
    '今天又想起了一起走过的小路',
  )
  await page.unroute('**/api/circles/*/habits/*/entries/*')
  await card.getByRole('button', { name: '留下这句话', exact: true }).click()
  await expect(card.locator('.weekly-own-answer')).toContainText('仅自己可见')
  await page.reload()
  await expect(card.locator('.weekly-own-answer')).toContainText('今天又想起了一起走过的小路')
  const data = await weekly(page.request, c.id)
  expect(data.entries).toEqual([])
  expect(data.myEntries[0].visibility).toBe('SELF')
  await card.getByRole('button', { name: '修改回答', exact: true }).click()
  await card.getByLabel('仅圈内可见', { exact: true }).check()
  await card.getByRole('button', { name: '保存修改', exact: true }).click()
  expect((await weekly(page.request, c.id)).entries[0].content).toBe('今天又想起了一起走过的小路')
})

test('并发冲突保留草稿，读取最新内容后核对再保存', async ({ page }) => {
  const c = await circle(page.request)
  await page.goto('/circles/' + c.id)
  const card = page.locator('.circle-weekly-question')
  await expect(card.getByLabel('我的本周回答')).toBeVisible()
  await card.getByLabel('我的本周回答').fill('这一页正在写的版本')
  const d = await weekly(page.request, c.id)
  await expect(
    await write(
      page.request,
      'put',
      '/api/circles/' + c.id + '/habits/' + d.habit.id + '/entries/' + d.habit.startDate,
      { revision: 0, content: '另一个页面已经保存的版本', visibility: 'SELF', skipped: false },
    ),
  ).toBeOK()
  await card.getByRole('button', { name: '留下这句话', exact: true }).click()
  await expect(card.getByRole('alert')).toContainText('其他页面修改')
  await expect(card.getByLabel('我的本周回答')).toHaveValue('这一页正在写的版本')
  await card.getByRole('button', { name: '读取已保存的版本', exact: true }).click()
  await expect(card.locator('.weekly-conflict-preview')).toContainText('另一个页面已经保存的版本')
  await expect(card.getByLabel('我的本周回答')).toHaveValue('这一页正在写的版本')
  await card.getByRole('button', { name: '保存修改', exact: true }).click()
  expect((await weekly(page.request, c.id)).myEntries[0].content).toBe('这一页正在写的版本')
})

test('圈友投影、陌生人拒绝与归档只读', async ({ page, browser, baseURL }) => {
  const circles = await (await page.request.get('/api/circles')).json()
  const c = circles.find((item: { name: string }) => item.name === '周末出逃计划')
  const d = await weekly(page.request, c.id)
  const path = '/api/circles/' + c.id + '/habits/' + d.habit.id + '/entries/' + d.habit.startDate
  await expect(
    await write(page.request, 'put', path, {
      revision: d.myEntries[0]?.revision ?? 0,
      content: '只留给自己的一句话',
      visibility: 'SELF',
      skipped: false,
    }),
  ).toBeOK()
  const peer = await browser.newContext({ baseURL })
  try {
    await login(peer.request, 'xiaolin')
    expect(JSON.stringify(await weekly(peer.request, c.id))).not.toContain('只留给自己的一句话')
    const mine = await weekly(page.request, c.id)
    await expect(
      await write(page.request, 'put', path, {
        revision: mine.myEntries[0].revision,
        content: '本周一起吃顿饭吧',
        visibility: 'CIRCLE',
        skipped: false,
      }),
    ).toBeOK()
    const peerPage = await peer.newPage()
    await peerPage.goto('/circles/' + c.id)
    await expect(peerPage.locator('.weekly-shared')).toContainText('本周一起吃顿饭吧')
    const privateCircle = await circle(page.request)
    expect(
      (
        await write(peer.request, 'post', '/api/circles/' + privateCircle.id + '/habits/weekly')
      ).status(),
    ).toBe(404)
  } finally {
    await peer.close()
  }
  const privateCircle = await circle(page.request)
  await weekly(page.request, privateCircle.id)
  await expect(
    await write(page.request, 'post', '/api/circles/' + privateCircle.id + '/archive'),
  ).toBeOK()
  await page.goto('/circles/' + privateCircle.id)
  await expect(page.locator('.circle-weekly-question')).toContainText('圈子已归档')
  await expect(page.locator('.circle-weekly-question textarea')).toHaveCount(0)
})

test('四档布局、选中字号、系统大字体与键盘可访问性', async ({ page }, testInfo) => {
  const c = await circle(page.request)
  await page.goto('/circles/' + c.id)
  const card = page.locator('.circle-weekly-question')
  await expect(card.getByLabel('我的本周回答')).toBeVisible()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )
    expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const controls = await card
      .locator('button, a, .weekly-visibility label')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height))
    expect(controls.every((height) => height >= 43.5)).toBe(true)
    const sizes = await page.locator('.circle-primary-tabs > button').evaluateAll((nodes) =>
      nodes.map((node) => ({
        size: getComputedStyle(node).fontSize,
        weight: getComputedStyle(node).fontWeight,
      })),
    )
    expect(new Set(sizes.map((item) => item.size)).size).toBe(1)
    expect(new Set(sizes.map((item) => item.weight)).size).toBe(1)
    await page.screenshot({ path: testInfo.outputPath('circle-' + width + '.png'), fullPage: true })
  }
  await page.setViewportSize({ width: 390, height: 900 })
  const audit = await new AxeBuilder({ page })
    .include('.circle-weekly-question')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(
    audit.violations.map((item) => ({
      id: item.id,
      targets: item.nodes.map((node) => node.target),
    })),
  ).toEqual([])
  await page.evaluate(() =>
    document.documentElement.setAttribute('data-accessibility-large-text', 'true'),
  )
  await page.setViewportSize({ width: 320, height: 900 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  expect(
    await card
      .getByLabel('我的本周回答')
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(18)
  await page.evaluate(() =>
    document.documentElement.removeAttribute('data-accessibility-large-text'),
  )
})

test('详情空语音与空文件按需展开，评论和补充操作始终可见', async ({ page }) => {
  const c = await circle(page.request)
  const response = await write(page.request, 'post', '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: c.id,
    title: '留下这段回忆',
    body: '这是我们想留住的一天。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await expect(response).toBeOK()
  const post = await response.json()
  await page.goto('/circles/' + c.id)
  await page
    .locator('[data-post-id]')
    .filter({ has: page.getByRole('button', { name: '留下这段回忆', exact: true }) })
    .getByRole('button', { name: '留下这段回忆', exact: true })
    .click()
  const dialog = page.locator('dialog.post-detail-modal[open]')
  await expect(dialog.locator('.voice-addition')).toHaveCount(1)
  await expect(dialog.locator('.voice-addition')).not.toHaveAttribute('open')
  await expect(dialog.getByRole('button', { name: '录一段语音', exact: true })).not.toBeVisible()
  await expect(dialog.locator('.library-empty-actions')).toBeVisible()
  await expect(dialog.getByRole('heading', { name: '还没有关联文件', exact: true })).toHaveCount(0)
  await dialog.locator('.voice-addition > summary').click()
  await expect(dialog.getByRole('button', { name: '录一段语音', exact: true })).toBeVisible()
  await dialog.locator('.library-empty-actions > summary').click()
  await expect(dialog.getByRole('button', { name: '选择一份文件', exact: true })).toBeVisible()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(
      dialog.locator('.post-detail-actions').getByRole('button', { name: '写评论', exact: true }),
    ).toBeInViewport()
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  expect(post.id).toBeGreaterThan(0)
})

test('详情已有照片、语音和文件直接可读，语音试听离开保护生效', async ({ page }, testInfo) => {
  const c = await circle(page.request)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const media = await page.request.post('/api/media', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: {
      file: {
        name: 'photo.png',
        mimeType: 'image/png',
        buffer: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4l8AAAAASUVORK5CYII=',
          'base64',
        ),
      },
    },
  })
  await expect(media).toBeOK()
  const response = await write(page.request, 'post', '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: c.id,
    title: '照片与声音都在这里',
    body: '照片在先，声音随后。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [(await media.json()).id],
  })
  await expect(response).toBeOK()
  const post = await response.json()
  await page.goto('/circles/' + c.id)
  await page.getByRole('button', { name: '照片与声音都在这里', exact: true }).click()
  const dialog = page.locator('dialog.post-detail-modal[open]')
  await expect(dialog.locator('.library-empty-actions')).toBeVisible()
  await dialog.locator('.library-empty-actions > summary').click()
  await dialog.getByRole('button', { name: '选择一份文件', exact: true }).click()
  const fileDialog = page.getByRole('dialog', { name: '保存一份文件', exact: true })
  await expect(fileDialog).toBeVisible()
  await fileDialog
    .locator('input[type=file]')
    .setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('一起出门的路线。'),
    })
  await fileDialog.getByLabel('文件标题', { exact: true }).fill('出游路线')
  await fileDialog.getByRole('button', { name: '保存文件', exact: true }).click()
  await expect(fileDialog).not.toBeVisible()
  await expect(
    dialog.getByRole('button', { name: '查看文件：出游路线', exact: true }),
  ).toBeVisible()
  await page.getByRole('dialog', { name: '文件详情与版本', exact: true }).getByRole('button', { name: '关闭', exact: true }).click()
  await dialog.locator('.voice-addition > summary').click()
  const audio = Buffer.alloc(44 + 1600)
  audio.write('RIFF', 0)
  audio.writeUInt32LE(audio.length - 8, 4)
  audio.write('WAVEfmt ', 8)
  audio.writeUInt32LE(16, 16)
  audio.writeUInt16LE(1, 20)
  audio.writeUInt16LE(1, 22)
  audio.writeUInt32LE(8000, 24)
  audio.writeUInt32LE(16000, 28)
  audio.writeUInt16LE(2, 32)
  audio.writeUInt16LE(16, 34)
  audio.write('data', 36)
  audio.writeUInt32LE(1600, 40)
  await dialog
    .locator('.voice-addition input[type=file]')
    .setInputFiles({ name: 'hello.wav', mimeType: 'audio/wav', buffer: audio })
  await expect(dialog.getByRole('button', { name: '保存语音', exact: true })).toBeVisible()
  await dialog.locator('.modal-header').getByRole('button', { name: '关闭', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '语音还没有保存', exact: true })
    .getByRole('button', { name: '继续试听', exact: true })
    .click()
  await expect(dialog.getByRole('button', { name: '保存语音', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '保存语音', exact: true }).click()
  await expect(dialog.locator('.voice-memo audio')).toHaveCount(1)
  await expect(dialog.locator('.voice-addition')).toHaveCount(0)
  const order = await dialog.evaluate((el) => {
    const photo = el.querySelector('.detail-photos')!,
      voice = el.querySelector('.voice-memo')!
    return !!(photo.compareDocumentPosition(voice) & Node.DOCUMENT_POSITION_FOLLOWING)
  })
  expect(order).toBe(true)
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('detail-' + width + '.png') })
  }
  await dialog.locator('.modal-header').getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByRole('button', { name: '照片与声音都在这里', exact: true }).click()
  await expect(dialog.locator('.voice-memo audio')).toHaveCount(1)
  await expect(
    dialog.getByRole('button', { name: '查看文件：出游路线', exact: true }),
  ).toBeVisible()
  expect(post.id).toBeGreaterThan(0)
})
