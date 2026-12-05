import { clickCircleManagement } from './helpers/circle-navigation'
import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const result = await page.request.post('/api/auth/login', {
    headers: { [csrf.headerName]: csrf.token },
    data: { username: 'demo', password: 'Between2026!' },
  })
  await expect(result).toBeOK()
})

type ClipboardWindow = Window & {
  copiedValue?: string
  allowLegacyCopy?: boolean
  readOriginalClipboard?: () => Promise<string>
}

for (const mode of ['missing', 'denied', 'modern'] as const) {
  test('邀请弹窗复制：' + mode, async ({ page }) => {
    await page.addInitScript((mode) => {
      const target = window as ClipboardWindow
      target.allowLegacyCopy = true
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value:
          mode === 'missing'
            ? undefined
            : {
                writeText: async (text: string) => {
                  if (mode === 'denied') throw new DOMException('Denied', 'NotAllowedError')
                  target.copiedValue = text
                },
              },
      })
      document.execCommand = (command: string) => {
        const active = document.activeElement as HTMLTextAreaElement | null
        if (command !== 'copy' || !target.allowLegacyCopy || !active?.closest('dialog[open]'))
          return false
        target.copiedValue = active.value.slice(active.selectionStart, active.selectionEnd)
        return true
      }
    }, mode)
    await page.goto('/circles/1')
    await clickCircleManagement(page, '邀请朋友')
    const dialog = page.getByRole('dialog', { name: '好朋友，就差你了' })
    const link = dialog.getByLabel('邀请链接')
    await expect(link).not.toHaveValue('')
    const value = await link.inputValue()
    await dialog.getByRole('button', { name: '复制链接', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '已复制', exact: true })).toBeVisible()
    expect(await page.evaluate(() => (window as ClipboardWindow).copiedValue)).toBe(value)
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    if (mode !== 'modern') {
      await page.evaluate(() => {
        ;(window as ClipboardWindow).allowLegacyCopy = false
      })
      await dialog.getByRole('button', { name: '已复制', exact: true }).click()
      await expect(dialog.getByRole('button', { name: '复制链接', exact: true })).toBeVisible()
      await expect(dialog.getByRole('alert')).toHaveCount(0)
      await expect(dialog.locator('.copy-guidance').getByRole('status')).toHaveText('浏览器未允许自动复制')
      await expect(dialog.locator('.copy-guidance')).toContainText('链接已选中')
      await expect(link).toBeFocused()
      expect(
        await link.evaluate((element) => {
          const input = element as HTMLInputElement
          return input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0)
        }),
      ).toBe(value)
      await page.evaluate(() => {
        ;(window as ClipboardWindow).allowLegacyCopy = true
      })
      await dialog.getByRole('button', { name: '复制链接', exact: true }).click()
      await expect(dialog.getByRole('alert')).toHaveCount(0)
      await expect(dialog.locator('.copy-guidance')).toHaveCount(0)
      await expect(dialog.getByRole('button', { name: '已复制', exact: true })).toBeVisible()
    }
  })
}

test('真实浏览器弹窗内兼容复制写入完整链接', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    ;(window as ClipboardWindow).readOriginalClipboard = navigator.clipboard.readText.bind(
      navigator.clipboard,
    )
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
  })
  await page.goto('/circles/1')
  await clickCircleManagement(page, '邀请朋友')
  const dialog = page.getByRole('dialog', { name: '好朋友，就差你了' })
  const value = await dialog.getByLabel('邀请链接').inputValue()
  await dialog.getByRole('button', { name: '复制链接', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '已复制', exact: true })).toBeVisible()
  expect(await page.evaluate(() => (window as ClipboardWindow).readOriginalClipboard!())).toBe(
    value,
  )
})

test('公开分享链接复用 HTTP 兼容复制', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    document.execCommand = () => {
      const active = document.activeElement as HTMLTextAreaElement | null
      if (!active?.closest('dialog[open]')) return false
      ;(window as ClipboardWindow).copiedValue = active.value
      return true
    }
  })
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible()
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const created = await page.request.post('/api/posts', {
    headers: { [csrf.headerName]: csrf.token },
    data: {
      kind: 'NOTE',
      visibility: 'SELF',
      title: '复制分享测试',
      body: '只有主动确认的内容公开',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    },
  })
  expect(created.ok()).toBe(true)
  const post = await created.json()
  await page.goto('/profile')
  await page.locator('[data-post-id="' + post.id + '"] summary[aria-label="记录更多操作"]').click()
  await page
    .locator('[data-post-id="' + post.id + '"]')
    .getByRole('button', { name: '创建公开链接', exact: true })
    .click()
  const dialog = page.getByRole('dialog', { name: '创建公开链接 · 持链接的人可查看' })
  await dialog.getByLabel('我已检查正文和照片，确认可向持链接的人公开').check()
  await dialog.getByRole('button', { name: '确认并创建公开链接' }).click()
  const value = await dialog.getByLabel('公开链接', { exact: true }).inputValue()
  await dialog.getByRole('button', { name: '复制链接', exact: true }).click()
  expect(await page.evaluate(() => (window as ClipboardWindow).copiedValue)).toBe(value)
  const cleanup = await page.request.get('/api/auth/csrf')
  const token = await cleanup.json()
  const removed = await page.request.delete('/api/posts/' + post.id, {
    headers: { [token.headerName]: token.token },
  })
  expect(removed.status()).toBe(200)
})

test('恢复码同样支持 HTTP 复制，失败后不会保留成功状态', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    ;(window as ClipboardWindow).allowLegacyCopy = true
    document.execCommand = () => {
      const active = document.activeElement as HTMLTextAreaElement | null
      if (!(window as ClipboardWindow).allowLegacyCopy || !active?.closest('dialog[open]'))
        return false
      ;(window as ClipboardWindow).copiedValue = active.value
      return true
    }
  })
  await page.goto('/security')
  await page.getByLabel('确认当前密码以生成恢复码', { exact: true }).fill('Between2026!')
  await page.getByRole('button', { name: '生成新的恢复码', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '生成新的恢复码？' })
    .getByRole('button', { name: '生成新恢复码', exact: true })
    .click()
  const dialog = page.getByRole('dialog', { name: '这组恢复码，只展示这一次' })
  await expect(dialog.getByRole('listitem')).toHaveCount(8)
  const codes = await dialog.getByRole('listitem').allTextContents()
  await dialog.getByRole('button', { name: '复制恢复码' }).click()
  await expect(dialog.getByRole('button', { name: '已复制', exact: true })).toBeVisible()
  expect(await page.evaluate(() => (window as ClipboardWindow).copiedValue)).toBe(codes.join('\n'))
  await page.evaluate(() => {
    ;(window as ClipboardWindow).allowLegacyCopy = false
  })
  await dialog.getByRole('button', { name: '已复制', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '复制恢复码', exact: true })).toBeVisible()
})
