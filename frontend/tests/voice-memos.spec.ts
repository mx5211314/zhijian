import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'

async function write(
  request: APIRequestContext,
  method: 'post' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function login(request: APIRequestContext, username = 'demo') {
  await expect(
    await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' }),
  ).toBeOK()
}
async function memory(request: APIRequestContext) {
  const circles = await (await request.get('/api/circles')).json()
  const circle = circles.find((row: { name: string }) => row.name === '周末出逃计划')
  const title = '语音手记 ' + randomUUID().slice(0, 8)
  const response = await write(request, 'post', '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title,
    body: '一起留住这一刻的声音。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await expect(response).toBeOK()
  return { ...((await response.json()) as { id: number }), circleId: circle.id as number, title }
}
async function open(page: Page, row: { circleId: number; title: string }) {
  await page.goto('/circles/' + row.circleId)
  await page.locator('[data-post-id]').getByRole('button', { name: row.title, exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await expect(detail.getByText('正在加载语音手记…')).not.toBeVisible()
  return detail
}
function wave() {
  const samples = 16000,
    bytes = Buffer.alloc(44 + samples * 2)
  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(36 + samples * 2, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(8000, 24)
  bytes.writeUInt32LE(16000, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++)
    bytes.writeInt16LE(Math.round(Math.sin((i * Math.PI * 2 * 440) / 8000) * 2000), 44 + i * 2)
  return { name: '共同回忆.wav', mimeType: 'audio/wav', buffer: bytes }
}
async function upload(request: APIRequestContext, postId: number, contributionId?: number) {
  const csrf = await (await request.get('/api/auth/csrf')).json(),
    file = wave()
  const response = await request.post('/api/posts/' + postId + '/voice-memos', {
    headers: { [csrf.headerName]: csrf.token },
    multipart: { file, ...(contributionId ? { contributionId } : {}) },
  })
  await expect(response).toBeOK()
  return (await response.json()) as { id: number; audioUrl: string }
}
test.beforeEach(async ({ page }) => {
  await login(page.request)
})

test('选择音频先本机试听，明确保存后才能鉴权播放和删除', async ({ page }) => {
  const row = await memory(page.request),
    detail = await open(page, row)
  const section = detail.getByRole('region', { name: '主记录语音手记' })
  await section.getByLabel('选择语音文件').setInputFiles(wave())
  await expect(section.getByLabel('试听尚未保存的语音')).toHaveAttribute('src', /^blob:/)
  expect(await (await page.request.get('/api/posts/' + row.id + '/voice-memos')).json()).toEqual([])
  await section.getByRole('button', { name: '保存语音', exact: true }).click()
  await expect(section.locator('audio')).toHaveAttribute('src', new RegExp('^/api/posts/'))
  await section.locator('audio').evaluate(async (element: HTMLAudioElement) => {
    await element.play()
  })
  await expect
    .poll(() => section.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime))
    .toBeGreaterThan(0)
  await section.locator('audio').evaluate((audio: HTMLAudioElement) => {
    ;(window as unknown as { previousVoicePlayer: HTMLAudioElement }).previousVoicePlayer = audio
  })
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  expect(
    await page.evaluate(() => {
      const audio = (window as unknown as { previousVoicePlayer: HTMLAudioElement })
        .previousVoicePlayer
      return audio.paused && !audio.hasAttribute('src')
    }),
  ).toBe(true)
  await page.locator('[data-post-id]').getByRole('button', { name: row.title, exact: true }).click()
  await section.getByRole('button', { name: '删除语音手记' }).click()
  const confirm = page.getByRole('alertdialog', { name: '删除语音手记' })
  await confirm.getByRole('button', { name: '删除语音', exact: true }).click()
  await expect(section.getByRole('button', { name: '录一段语音' })).toBeVisible()
})

test('浏览器 MediaRecorder 实际录制、停止试听、手动保存 WebM', async ({ page }) => {
  const row = await memory(page.request),
    detail = await open(page, row)
  const section = detail.getByRole('region', { name: '主记录语音手记' })
  await section.getByRole('button', { name: '录一段语音' }).click()
  await expect(section.getByRole('timer')).toContainText('00:01')
  await section.getByRole('button', { name: '停止并试听' }).click()
  await expect(section.getByLabel('试听尚未保存的语音')).toBeVisible()
  expect(await (await page.request.get('/api/posts/' + row.id + '/voice-memos')).json()).toEqual([])
  await section.getByRole('button', { name: '保存语音', exact: true }).click()
  await expect(section.locator('audio')).toHaveAttribute('src', new RegExp('^/api/'))
  const memos = await (await page.request.get('/api/posts/' + row.id + '/voice-memos')).json()
  expect(memos).toHaveLength(1)
  expect(memos[0].contentType).toBe('audio/webm')
  await section.locator('audio').evaluate(async (element: HTMLAudioElement) => {
    await element.play()
  })
  await expect
    .poll(() => section.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime))
    .toBeGreaterThan(0)
})

test('关闭详情立即释放正在使用的麦克风，重新打开没有残留试听', async ({ page }) => {
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    const state = window as unknown as { voiceTracks: MediaStreamTrack[] }
    state.voiceTracks = []
    navigator.mediaDevices.getUserMedia = async (options) => {
      const stream = await original(options)
      state.voiceTracks.push(...stream.getTracks())
      return stream
    }
  })
  const row = await memory(page.request),
    detail = await open(page, row)
  await detail.getByRole('button', { name: '录一段语音' }).click()
  await expect(detail.getByRole('timer')).toBeVisible()
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { voiceTracks: MediaStreamTrack[] }).voiceTracks.every(
          (track) => track.readyState === 'ended',
        ),
      ),
    )
    .toBe(true)
  await page.locator('[data-post-id]').getByRole('button', { name: row.title, exact: true }).click()
  await expect(detail.getByRole('button', { name: '录一段语音' })).toBeVisible()
  await expect(detail.getByLabel('试听尚未保存的语音')).toHaveCount(0)
  expect(await (await page.request.get('/api/posts/' + row.id + '/voice-memos')).json()).toEqual([])
})

test('补充作者保留独立署名，其他圈友只能播放，退圈后旧路径失效', async ({ page, browser }) => {
  const row = await memory(page.request),
    main = await upload(page.request, row.id)
  const friend = await browser.newContext({ baseURL: 'http://127.0.0.1:5196' })
  try {
    await login(friend.request, 'xiaolin')
    const response = await write(
      friend.request,
      'post',
      '/api/posts/' + row.id + '/contributions',
      { body: '我记得当时的笑声。', mediaIds: [] },
    )
    await expect(response).toBeOK()
    const contribution = (await response.json()).contributions[0]
    await upload(friend.request, row.id, contribution.id)
    const detail = await open(page, row)
    await expect(detail.getByRole('region', { name: '补充语音手记' })).toContainText('小林的语音')
    await expect(
      detail
        .getByRole('region', { name: '补充语音手记' })
        .getByRole('button', { name: '删除语音手记' }),
    ).toHaveCount(0)
    const other = await friend.newPage(),
      otherDetail = await open(other, row)
    await expect(
      otherDetail.getByRole('region', { name: '主记录语音手记' }).getByRole('button'),
    ).toHaveCount(0)
    const range = await friend.request.get(main.audioUrl, { headers: { Range: 'bytes=0-15' } })
    expect(range.status()).toBe(206)
    expect(range.headers()['cache-control']).toBe('no-store')
    const members = await (
      await page.request.get('/api/circles/' + row.circleId + '/members')
    ).json()
    const friendId = members.find(
      (m: { user: { username: string } }) => m.user.username === 'xiaolin',
    ).user.id
    await expect(
      await write(page.request, 'delete', '/api/circles/' + row.circleId + '/members/' + friendId),
    ).toBeOK()
    expect((await friend.request.get(main.audioUrl)).status()).toBe(404)
    expect((await friend.request.get('/api/posts/' + row.id + '/voice-memos')).status()).toBe(404)
  } finally {
    await friend.close()
  }
})

test('仅自己可见的回忆没有圈内语音入口，也不请求录音接口', async ({ page }) => {
  const title = '私密回忆 ' + randomUUID().slice(0, 8)
  await expect(
    await write(page.request, 'post', '/api/posts', {
      kind: 'MEMORY',
      visibility: 'SELF',
      title,
      body: '留给自己的回忆',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    }),
  ).toBeOK()
  const requests: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/api/posts/') && path.split('/')[4] === 'voice-memos')
      requests.push(request.url())
  })
  await page.goto('/memories')
  await page.locator('[data-post-id]').getByRole('button', { name: title, exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await expect(detail).toContainText(title)
  await expect(detail.getByRole('region', { name: '主记录语音手记' })).toHaveCount(0)
  expect(requests).toEqual([])
})

test('移动端试听操作不溢出，页面保留键盘和无障碍结构', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const row = await memory(page.request),
    detail = await open(page, row)
  await detail.getByLabel('选择语音文件').setInputFiles(wave())
  await expect(detail.getByRole('button', { name: '保存语音', exact: true })).toBeVisible()
  expect(await detail.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
  const result = await new AxeBuilder({ page }).include('dialog[open]').analyze()
  expect(result.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual(
    [],
  )
  await page.screenshot({
    path: '../runtime/voice-memo-validation-20261126/voice-mobile.png',
    fullPage: false,
  })
})
