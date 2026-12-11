import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Page, type Locator } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { confirmPhotoReview } from './helpers/photo-review'

const unique = (text: string) => text + randomUUID().slice(0, 8)
async function write(
  request: APIRequestContext,
  method: 'post' | 'put',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response.json()
}
async function ready(page: Page) {
  const config = await (await page.request.get('/api/auth/config')).json()
  expect(config.demo).toBe(true)
  // 服务开始响应时示例数据可能仍在初始化；显式等待登录成功再测试页面。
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
      { timeout: 20000, intervals: [2000, 4000] },
    )
    .toBe(200)
  await page.goto('/drafts')
  await expect(page.getByRole('heading', { name: '没写完的，也先留住。' })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        })
      })
  })
  // 测试先完成真实 worker 的离线准备，不依赖浏览器何时调度空闲预加载。
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    await new Promise<void>((done, fail) => {
      const channel = new MessageChannel()
      const timer = setTimeout(() => {
        channel.port1.close()
        fail(new Error('离线准备未完成'))
      }, 30000)
      channel.port1.onmessage = (event) => {
        clearTimeout(timer)
        channel.port1.close()
        if (event.data?.type === 'OFFLINE_READY') done()
        else fail(new Error('离线资源准备失败'))
      }
      registration.active!.postMessage({ type: 'PREPARE_OFFLINE' }, [channel.port2])
    })
  })
  const offlineAssets = await page.evaluate(async () => {
    const source = await (await fetch('/sw.js')).text()
    return JSON.parse(source.match(/^const OFFLINE = (.*)$/m)![1]!) as string[]
  })
  expect(offlineAssets.length).toBeGreaterThan(0)
  await expect
    .poll(
      () =>
        page.evaluate(
          async (paths) =>
            (await Promise.all(paths.map((path) => caches.match(path)))).every(Boolean),
          offlineAssets,
        ),
      { timeout: 30000 },
    )
    .toBe(true)
}
async function composer(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: '记一件小事', exact: true }).last().click()
  const editor = page.getByRole('dialog', { name: '记一件小事', exact: true })
  await expect(editor.getByRole('textbox', { name: '今天有什么想留住的？' })).toBeEnabled()
  await editor.getByText('更多选项 · 标题、一起写与整理', { exact: true }).click()
  return editor
}
async function recover(page: Page): Promise<Locator> {
  await page
    .locator('[data-local-draft-id]')
    .first()
    .getByRole('button', { name: '恢复并继续写' })
    .click()
  const editor = page.locator('dialog.composer-modal[open]')
  await expect(editor).toBeVisible()
  return editor
}
async function photo(page: Page, color: string) {
  return Buffer.from(
    await page.evaluate((value) => {
      const canvas = document.createElement('canvas')
      canvas.width = 40
      canvas.height = 28
      const context = canvas.getContext('2d')!
      context.fillStyle = value
      context.fillRect(0, 0, 40, 28)
      return canvas.toDataURL('image/png').split(',')[1]!
    }, color),
    'base64',
  )
}
async function storage(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('between-private-writing', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const records = await new Promise<{ content: { body: string }; photos: unknown[] }[]>(
      (resolve, reject) => {
        const request = db.transaction('drafts', 'readonly').objectStore('drafts').getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      },
    )
    db.close()
    return {
      owner: localStorage.getItem('between:writing-owner'),
      journals: Object.keys(localStorage)
        .filter((key) => key.startsWith('between:writing:'))
        .map((key) => JSON.parse(localStorage.getItem(key)!)),
      records: records.map((record) => ({
        body: record.content.body,
        photos: record.photos.length,
      })),
    }
  })
}
const input = (title: string, body: string, revision = 0) => ({
  kind: 'NOTE',
  visibility: 'SELF',
  title,
  body,
  revision,
  timeLabel: '',
  location: '',
  linkUrl: '',
  mediaIds: [],
})

test('断网重开恢复最后文字、照片顺序与说明，联网后由用户同步且不自动发布', async ({
  page,
  context,
}) => {
  await ready(page)
  const title = unique('离线完整恢复')
  const first = await photo(page, '#335944'),
    second = await photo(page, '#a27042')
  await context.setOffline(true)
  await page.goto('/offline')
  const editor = await composer(page)
  await editor.getByRole('textbox', { name: '标题（可以不写）' }).fill(title)
  await editor.getByRole('textbox', { name: '今天有什么想留住的？' }).fill('断网时的最后一句文字。')
  await editor.getByLabel('从相册选择照片', { exact: true }).setInputFiles([
    { name: '绿叶.png', mimeType: 'image/png', buffer: first },
    { name: '秋日.png', mimeType: 'image/png', buffer: second },
  ])
  await expect(editor.locator('[data-organizer-photo]')).toHaveCount(2)
  for (const summary of await editor.locator('.photo-caption-editor > summary').all())
    await summary.click()
  await editor.getByRole('button', { name: '调整顺序', exact: true }).click()
  await editor.getByLabel('第1张照片说明', { exact: true }).fill('绿叶说明')
  await editor.getByLabel('第2张照片说明', { exact: true }).fill('秋日说明')
  await editor.getByRole('button', { name: '前移第2张照片' }).click()
  await editor.getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByRole('button', { name: '留在本机并关闭', exact: true }).click()
  await page.reload()
  await expect(page).toHaveURL(/[/]offline$/)
  const restored = await recover(page)
  await expect(restored.getByRole('textbox', { name: '今天有什么想留住的？' })).toHaveValue(
    '断网时的最后一句文字。',
  )
  for (const summary of await restored.locator('.photo-caption-editor > summary').all())
    await summary.click()
  await expect(restored.getByLabel('第1张照片说明', { exact: true })).toHaveValue('秋日说明')
  await expect(restored.getByLabel('第2张照片说明', { exact: true })).toHaveValue('绿叶说明')
  await expect(restored.locator('[data-organizer-photo] img')).toHaveCount(2)
  expect(
    await restored
      .locator('[data-organizer-photo] img')
      .evaluateAll((images) =>
        images.every((image) => (image as HTMLImageElement).naturalWidth > 0),
      ),
  ).toBe(true)
  await context.setOffline(false)
  await expect(
    restored.getByRole('status').filter({ hasText: '网络已恢复，有本机内容待同步' }),
  ).toBeVisible()
  expect(
    (await (await page.request.get('/api/drafts')).json()).filter(
      (draft: { title: string }) => draft.title === title,
    ),
  ).toHaveLength(0)
  await confirmPhotoReview(restored)
  await restored.getByRole('button', { name: '保存草稿', exact: true }).click()
  await expect(restored).not.toBeVisible()
  const draft = (await (await page.request.get('/api/drafts')).json()).find(
    (item: { title: string }) => item.title === title,
  )
  expect(draft.images.map((image: { caption: string }) => image.caption)).toEqual([
    '秋日说明',
    '绿叶说明',
  ])
  expect(
    (await (await page.request.get('/api/posts?search=' + encodeURIComponent(title))).json()).items,
  ).toHaveLength(0)
  const cached = await page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys())
      for (const request of await (await caches.open(name)).keys())
        urls.push(new URL(request.url).pathname)
    return urls
  })
  expect(cached.some((path) => path.endsWith('.js') && path.startsWith('/assets/'))).toBe(true)
  expect(cached.some((path) => path.startsWith('/api') || path.startsWith('/images/'))).toBe(false)
})

test('发布响应丢失后重开锁定正文，沿用原标识确认且只有一条记录', async ({ page }) => {
  await ready(page)
  const title = unique('发布响应丢失')
  const editor = await composer(page)
  await selectOption(editor.getByLabel('发到哪里'), 'self')
  await editor.getByRole('textbox', { name: '标题（可以不写）' }).fill(title)
  await editor
    .getByRole('textbox', { name: '今天有什么想留住的？' })
    .fill('服务端已经保存，但客户端没有收到响应。')
  const keys: string[] = []
  await page.route('**/api/drafts/*/publish', async (route) => {
    keys.push(route.request().headers()['idempotency-key']!)
    const response = await route.fetch()
    expect(response.ok()).toBe(true)
    if (keys.length === 1) await route.abort('connectionreset')
    else await route.fulfill({ response })
  })
  await editor.getByRole('button', { name: '发布', exact: true }).click()
  await expect(editor.getByRole('button', { name: '确认上次发布', exact: true })).toBeEnabled()
  await expect(editor.getByRole('textbox', { name: '今天有什么想留住的？' })).toBeDisabled()
  // 失败后的保存按钮会显示重试文案，仍须验证该独立保存操作不可用。
  await expect(editor.locator('.composer-action-buttons > button[type="button"]')).toBeDisabled()
  await page.reload()
  const restored = await recover(page)
  await expect(restored.getByRole('textbox', { name: '今天有什么想留住的？' })).toBeDisabled()
  await restored.getByRole('button', { name: '确认上次发布', exact: true }).click()
  await expect(restored).not.toBeVisible()
  expect(keys).toHaveLength(2)
  expect(keys[1]).toBe(keys[0])
  const feed = await (
    await page.request.get('/api/posts?search=' + encodeURIComponent(title))
  ).json()
  expect(feed.items.filter((post: { title: string }) => post.title === title)).toHaveLength(1)
  expect((await storage(page)).journals).toHaveLength(0)
})

for (const keepLocal of [false, true])
  test(
    '多端冲突可以选择保留' + (keepLocal ? '本机版本并显式同步' : '云端版本'),
    async ({ page, context }) => {
      await ready(page)
      const title = unique('修订冲突')
      const draft = await write(page.request, 'post', '/api/drafts', input(title, '原始版本'))
      await page.reload()
      await page
        .locator('[data-draft-id="' + draft.id + '"]')
        .getByRole('button', { name: '继续写', exact: true })
        .click()
      const editor = page.locator('dialog.composer-modal[open]')
      await context.setOffline(true)
      await editor.getByRole('textbox', { name: '今天有什么想留住的？' }).fill('本机修改的正文')
      await write(page.request, 'put', '/api/drafts/' + draft.id, input(title, '另一台设备的正文'))
      await context.setOffline(false)
      await editor.getByRole('button', { name: '同步草稿', exact: true }).click()
      await expect(editor.getByLabel('选择保留版本')).toBeVisible()
      await editor
        .getByRole('button', { name: keepLocal ? '保留本机版本' : '保留云端版本', exact: true })
        .click()
      await expect(editor.getByLabel('选择保留版本')).toHaveCount(0)
      const latest = await (await page.request.get('/api/drafts/' + draft.id)).json()
      expect(latest.body).toBe('另一台设备的正文')
      await expect(editor.getByRole('textbox', { name: '今天有什么想留住的？' })).toHaveValue(
        keepLocal ? '本机修改的正文' : '另一台设备的正文',
      )
      if (keepLocal) {
        await editor.getByRole('button', { name: '同步草稿', exact: true }).click()
        await expect(editor.getByText('草稿已同步，仅自己可见', { exact: true })).toBeVisible()
        expect((await (await page.request.get('/api/drafts/' + draft.id)).json()).body).toBe(
          '本机修改的正文',
        )
      }
    },
  )

test('清空最后文字和移除全部照片后不会恢复已删除的内容', async ({ page, context }) => {
  await ready(page)
  const image = await photo(page, '#335944')
  await context.setOffline(true)
  await page.goto('/offline')
  const editor = await composer(page)
  const text = editor.getByRole('textbox', { name: '今天有什么想留住的？' })
  await text.fill('这句内容随后被清空')
  await text.fill('')
  await editor
    .getByLabel('从相册选择照片', { exact: true })
    .setInputFiles({ name: '移除.png', mimeType: 'image/png', buffer: image })
  await expect(editor.locator('[data-organizer-photo]')).toHaveCount(1)
  await editor.getByRole('button', { name: '移除照片', exact: true }).click()
  await expect(editor.locator('[data-organizer-photo]')).toHaveCount(0)
  await editor.getByRole('button', { name: '关闭', exact: true }).click()
  await page.reload()
  await expect(page.locator('[data-local-draft-id]')).toHaveCount(0)
  const saved = await storage(page)
  expect(saved.records.every((record) => record.body === '' && record.photos === 0)).toBe(true)
  expect(
    saved.journals.every((journal) => journal.content.body === '' && journal.photoIds.length === 0),
  ).toBe(true)
})

test('另一标签页退出清理正文与照片，迟到的保存响应不能写回本机', async ({ page, context }) => {
  await ready(page)
  const other = await context.newPage()
  await other.goto('/drafts')
  const title = unique('退出后的迟到响应')
  let release!: () => void, received!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const arrived = new Promise<void>((resolve) => {
    received = resolve
  })
  await page.route('**/api/drafts', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    expect(response.ok()).toBe(true)
    received()
    await held
    await route.fulfill({ response })
  })
  try {
    const editor = await composer(page)
    await editor.getByRole('textbox', { name: '标题（可以不写）' }).fill(title)
    await editor.getByRole('textbox', { name: '今天有什么想留住的？' }).fill('退出前还在保存')
    await arrived
    await other.getByRole('button', { name: '退出登录', exact: true }).click()
    await expect(page.locator('dialog.composer-modal[open]')).toHaveCount(0)
    await expect(page.locator('.app-shell')).toHaveCount(0)
    release()
    await expect.poll(async () => (await storage(page)).records.length).toBe(0)
    const clean = await storage(page)
    expect(clean.owner).toBeNull()
    expect(clean.journals).toHaveLength(0)
    await page.reload()
    expect((await storage(page)).records).toHaveLength(0)
  } finally {
    release()
    await other.close()
  }
})

test('手机入口可打开安装说明，版本更新等待确认并在刷新后保留草稿', async ({ page, context }) => {
  await ready(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '添加到手机桌面', exact: true }).click()
  const help = page.getByRole('dialog', { name: '把之间放到手机桌面', exact: true })
  await expect(help).toContainText('添加到主屏幕')
  await help.getByRole('button', { name: '知道了', exact: true }).click()
  const swPath = join(process.env.BETWEEN_OFFLINE_TEST_DIST!, 'sw.js')
  const original = await readFile(swPath, 'utf8')
  try {
    const origin = await page.evaluate(() => performance.timeOrigin)
    await writeFile(
      swPath,
      original.replace(/between-shell-([a-f0-9]+)/, 'between-shell-$1-test-update'),
    )
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())!.update()
    })
    await expect(page.getByText('有新版可用', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin)
    const editor = await composer(page)
    await context.setOffline(true)
    await editor.getByRole('textbox', { name: '标题（可以不写）' }).fill('更新前最后输入')
    await editor
      .getByRole('textbox', { name: '今天有什么想留住的？' })
      .fill('新版刷新后也要恢复的文字')
    await editor.getByRole('button', { name: '关闭', exact: true }).click()
    await page.getByRole('button', { name: '留在本机并关闭', exact: true }).click()
    await expect(editor).toHaveCount(0)
    await expect(page.locator('[data-local-draft-id]')).toHaveCount(1)
    await context.setOffline(false)
    const status = page.getByRole('complementary', { name: '写作与应用状态' })
    await expect(status).toContainText('有本机草稿待同步')
    await status.getByRole('button', { name: /还有 .* 项状态/ }).click()
    await page.getByRole('button', { name: '更新并刷新', exact: true }).click()
    await page.waitForFunction((previous) => performance.timeOrigin !== previous, origin)
    const restored = await recover(page)
    await expect(restored.getByRole('textbox', { name: '今天有什么想留住的？' })).toHaveValue(
      '新版刷新后也要恢复的文字',
    )
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  } finally {
    await writeFile(swPath, original)
  }
})
