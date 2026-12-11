import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { confirmPhotoReview } from './helpers/photo-review'

async function login(page: Page) {
  const config = await (await page.request.get('/api/auth/config')).json()
  expect(config.demo).toBe(true)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  await expect(
    await page.request.post('/api/auth/login', {
      headers: { [csrf.headerName]: csrf.token },
      data: { username: config.username, password: config.password },
    }),
  ).toBeOK()
}

for (const width of [320, 390, 430, 1440]) {
  test(
    width + 'px：新照片暂存失败撤回预览，可重新导入，刷新仍保留照片和期间正文',
    async ({ page }) => {
      await login(page)
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/')
      await page
        .locator('.quick-composer')
        .getByRole('button', { name: '记一件小事', exact: true })
        .click()
      const editor = page.locator('.composer-modal')
      const field = editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true })
      const text = '导入中断期间仍然保留正文-' + randomUUID()
      const file = {
        name: '重新导入.jpg',
        mimeType: 'image/jpeg',
        buffer: readFileSync(resolve('public/images/coast.jpg')),
      }
      await expect(field).toBeEnabled()
      await page.evaluate((bodyText) => {
        const original = IDBObjectStore.prototype.put
        IDBObjectStore.prototype.put = function (value, ...args) {
          const request = original.call(this, value, ...args)
          if (this.name === 'drafts' && value.photos?.length) {
            IDBObjectStore.prototype.put = original
            const body = document.querySelector<HTMLTextAreaElement>(
              '.composer-modal .composer-fields > label > textarea',
            )!
            body.value = bodyText
            body.dispatchEvent(new Event('input', { bubbles: true }))
            this.transaction.abort()
          }
          return request
        }
      }, text)
      const input = editor.getByLabel('从相册选择照片', { exact: true })
      await input.setInputFiles(file)
      await expect(
        editor.getByRole('alert').filter({ hasText: '无法导入「重新导入.jpg」' }),
      ).toBeVisible()
      await expect(editor.locator('[data-organizer-photo]')).toHaveCount(0)
      await expect(field).toHaveValue(text)
      await expect(editor.getByRole('button', { name: '相册', exact: true })).toBeEnabled()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true)

      // 先刷新核对失败预览没有写回恢复记录，再选择同一文件重试。
      await page.reload()
      await page.goto('/drafts')
      await page
        .locator('[data-local-draft-id]')
        .filter({ hasText: text })
        .getByRole('button', { name: '恢复并继续写', exact: true })
        .click()
      await expect(field).toHaveValue(text)
      await expect(editor.locator('[data-organizer-photo]')).toHaveCount(0)
      await input.setInputFiles(file)
      await expect(editor.locator('[data-organizer-photo]')).toHaveCount(1)
      await confirmPhotoReview(editor)
      await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
      await expect(editor).not.toBeVisible()

      await page.reload()
      const drafts = await page.request.get('/api/drafts')
      await expect(drafts).toBeOK()
      const saved = (await drafts.json()).find((draft: { body: string }) => draft.body === text)
      expect(saved).toBeTruthy()
      expect(saved.images).toHaveLength(1)
      await expect(await page.request.get(saved.images[0].url)).toBeOK()
    },
  )
}

for (const width of [320, 390, 430, 1440]) {
  test(width + 'px：圈子和个人页面只标记一个当前导航', async ({ page }) => {
    await login(page)
    await page.setViewportSize({ width, height: 844 })
    const routes = [
      ['/', '日常'],
      ['/circle-todos', '圈子'],
      ['/capsules?circle=1', '圈子'],
      ['/capsules', '回忆'],
      ['/draft-collaborations', '回忆'],
      ['/profile', '我的'],
      ['/drafts', '我的'],
    ] as const
    for (const [path, label] of routes) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
      const selected = page.locator('.mobile-nav a[aria-current=page]')
      await expect(selected).toHaveCount(1)
      await expect(selected).toHaveText(label)
      await expect(page.locator('.mobile-nav a.active')).toHaveCount(1)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true)
      if (width < 768) {
        const box = (await selected.boundingBox())!
        expect(box.width).toBeGreaterThanOrEqual(44)
        expect(box.height).toBeGreaterThanOrEqual(44)
      }
    }
  })
}

for (const reload of [false, true]) {
  test(
    '发布成功但本机清理中断，' + (reload ? '刷新恢复' : '原位重试') + '仍只发布一条',
    async ({ page }) => {
      await login(page)
      await page.setViewportSize({ width: reload ? 390 : 1440, height: 844 })
      await page.goto('/')
      await page
        .locator('.quick-composer')
        .getByRole('button', { name: '记一件小事', exact: true })
        .click()
      const editor = page.locator('.composer-modal')
      const text = '清理中断保留发布结果-' + randomUUID()
      await editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }).fill(text)
      await page.evaluate(() => {
        const original = IDBObjectStore.prototype.delete
        IDBObjectStore.prototype.delete = function (key) {
          const request = original.call(this, key)
          if (this.name === 'drafts') {
            IDBObjectStore.prototype.delete = original
            this.transaction.abort()
          }
          return request
        }
      })
      const published = page.waitForResponse((response) => {
        const parts = new URL(response.url()).pathname.split('/')
        return (
          response.request().method() === 'POST' && parts[2] === 'drafts' && parts[4] === 'publish'
        )
      })
      await editor.getByRole('button', { name: '发布', exact: true }).click()
      expect((await published).ok()).toBe(true)
      await expect(
        editor.getByRole('alert').filter({ hasText: '本机草稿清理未完成' }),
      ).toBeVisible()
      expect(
        await page.evaluate(() =>
          Object.entries(localStorage).some(
            ([key, value]) =>
              key.startsWith('between:writing:') && Boolean(JSON.parse(value).pendingPublish),
          ),
        ),
      ).toBe(true)
      if (reload) {
        await page.reload()
        await page.goto('/drafts')
        const local = page.locator('[data-local-draft-id]').filter({ hasText: text })
        await local.getByRole('button', { name: '恢复并继续写', exact: true }).click()
      }
      const confirm = editor.getByRole('button', { name: '确认上次发布', exact: true })
      await expect(confirm).toBeEnabled()
      await expect(
        editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }),
      ).toBeDisabled()
      await confirm.click()
      await expect(editor).not.toBeVisible()
      const response = await page.request.get(
        '/api/posts?scope=mine&search=' + encodeURIComponent(text),
      )
      await expect(response).toBeOK()
      expect(
        (await response.json()).items.filter((post: { body: string }) => post.body === text),
      ).toHaveLength(1)
    },
  )
}

for (const width of [320, 390, 430, 1440]) {
  test(
    width + 'px：恢复时旧副本清理失败仍可编辑，照片和正文刷新后保留并可同步',
    async ({ page }) => {
      await login(page)
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/')
      await page
        .locator('.quick-composer')
        .getByRole('button', { name: '记一件小事', exact: true })
        .click()
      const editor = page.locator('.composer-modal')
      const text = '恢复清理失败-' + randomUUID()
      const field = editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true })
      await editor.getByLabel('从相册选择照片', { exact: true }).setInputFiles({
        name: '恢复照片.jpg',
        mimeType: 'image/jpeg',
        buffer: readFileSync(resolve('public/images/coast.jpg')),
      })
      await expect(editor.locator('[data-organizer-photo]')).toHaveCount(1)
      await field.fill(text)
      await expect
        .poll(() =>
          page.evaluate(async (body) => {
            const db = await new Promise<IDBDatabase>((done, fail) => {
              const request = indexedDB.open('between-private-writing', 1)
              request.onsuccess = () => done(request.result)
              request.onerror = () => fail(request.error)
            })
            try {
              return await new Promise<boolean>((done, fail) => {
                const request = db.transaction('drafts', 'readonly').objectStore('drafts').getAll()
                request.onsuccess = () =>
                  done(
                    request.result.some(
                      (draft) => draft.content.body === body && draft.photos.length === 1,
                    ),
                  )
                request.onerror = () => fail(request.error)
              })
            } finally {
              db.close()
            }
          }, text),
        )
        .toBe(true)

      await page.reload()
      await page.goto('/drafts')
      const local = page.locator('[data-local-draft-id]').filter({ hasText: text })
      await expect(local).toHaveCount(1)
      const originalId = await local.getAttribute('data-local-draft-id')
      await page.evaluate(() => {
        const original = IDBObjectStore.prototype.delete
        IDBObjectStore.prototype.delete = function (key) {
          const request = original.call(this, key)
          if (this.name === 'drafts') {
            IDBObjectStore.prototype.delete = original
            this.transaction.abort()
          }
          return request
        }
      })
      await local.getByRole('button', { name: '恢复并继续写', exact: true }).click()
      await expect(field).toBeEnabled()
      await expect(field).toHaveValue(text)
      await expect(editor.getByRole('status').filter({ hasText: '原副本清理未完成' })).toBeVisible()
      const continued = text + '；恢复后继续写的文字'
      await field.fill(continued)
      await confirmPhotoReview(editor)
      await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
      await expect(editor).not.toBeVisible()

      await page.reload()
      const response = await page.request.get('/api/drafts')
      await expect(response).toBeOK()
      const saved = (await response.json()).find(
        (draft: { body: string }) => draft.body === continued,
      )
      expect(saved).toBeTruthy()
      expect(saved.images).toHaveLength(1)
      const media = await page.request.get(saved.images[0].url)
      await expect(media).toBeOK()
      await expect(page.locator('[data-local-draft-id="' + originalId + '"]')).toContainText(text)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true)
    },
  )
}
