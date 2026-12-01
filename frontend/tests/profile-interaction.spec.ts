import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { resolve } from 'node:path'
import type { User } from '../src/types'

let original: User

async function updateProfile(page: Page, data: unknown) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  return page.request.patch('/api/profile', { headers: { [csrf.headerName]: csrf.token }, data })
}

async function openEditor(page: Page) {
  await page.goto('/profile')
  await page.getByRole('button', { name: '编辑资料', exact: true }).click()
  return page.getByRole('dialog', { name: '编辑个人资料', exact: true })
}

test.beforeEach(async ({ page, baseURL }) => {
  // 只能写隔离 E2E 内存库，禁止把这组测试指向正在使用的账号或公网。
  expect(baseURL).toBe('http://127.0.0.1:5174')
  const config = await (await page.request.get('/api/auth/config')).json()
  expect(config.demo).toBe(true)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  await expect(
    await page.request.post('/api/auth/login', {
      headers: { [csrf.headerName]: csrf.token },
      data: { username: 'demo', password: 'Between2026!' },
    }),
  ).toBeOK()
  original = await (await page.request.get('/api/auth/me')).json()
  await expect(
    await updateProfile(page, {
      displayName: original.displayName,
      bio: original.bio,
      avatarColor: original.avatarColor,
      avatar: { mediaId: null },
    }),
  ).toBeOK()
})

test.afterEach(async ({ page }) => {
  await expect(
    await updateProfile(page, {
      displayName: original.displayName,
      bio: original.bio,
      avatarColor: original.avatarColor,
      avatar: { mediaId: null },
    }),
  ).toBeOK()
})

test('头像模式互斥，选图按钮打开文件选择，保存之前只在本地预览', async ({ page }, testInfo) => {
  let uploads = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/media') uploads++
  })
  const dialog = await openEditor(page)
  await expect(dialog.getByRole('button', { name: '文字头像', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(dialog.getByRole('group', { name: '文字头像底色' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '上传照片', exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: '照片头像', exact: true }).click()
  await expect(dialog.getByRole('group', { name: '文字头像底色' })).toHaveCount(0)
  await expect(dialog.locator('input[type=file]')).toBeHidden()
  const choosing = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: '上传照片', exact: true }).click()
  await (await choosing).setFiles(resolve('public/images/coast.jpg'))
  await expect(dialog.locator('.profile-avatar-preview img')).toBeVisible()
  await expect(dialog.getByRole('button', { name: '更换照片', exact: true })).toBeEnabled()
  expect(uploads).toBe(0)
  await dialog.screenshot({ path: testInfo.outputPath('profile-photo-desktop.png') })
})

test('照片头像保存和刷新保留，恢复文字后旧地址失效', async ({ page }) => {
  let dialog = await openEditor(page)
  await dialog.getByRole('button', { name: '照片头像', exact: true }).click()
  await dialog.locator('input[type=file]').setInputFiles(resolve('public/images/coast.jpg'))
  await expect(dialog.locator('.profile-avatar-preview img')).toBeVisible()
  await dialog.getByRole('button', { name: '保存资料', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  const saved: User = await (await page.request.get('/api/auth/me')).json()
  expect(saved.avatarUrl).toMatch(/^\/api\/media\//)
  expect((await page.request.get(saved.avatarUrl!)).status()).toBe(200)
  await page.reload()
  await page.getByRole('button', { name: '编辑资料', exact: true }).click()
  dialog = page.getByRole('dialog', { name: '编辑个人资料', exact: true })
  await expect(dialog.getByRole('button', { name: '照片头像', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(dialog.getByRole('group', { name: '文字头像底色' })).toHaveCount(0)
  await dialog.getByRole('button', { name: '文字头像', exact: true }).click()
  await expect(dialog.locator('.profile-avatar-preview img')).toHaveCount(0)
  await expect(dialog.getByRole('group', { name: '文字头像底色' })).toBeVisible()
  await dialog.getByRole('button', { name: '保存资料', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  expect((await (await page.request.get('/api/auth/me')).json()).avatarUrl).toBeFalsy()
  expect((await page.request.get(saved.avatarUrl!)).status()).toBe(404)
})

test('未保存确认属于站内，默认继续编辑、Escape 保留、确认才放弃', async ({ page }, testInfo) => {
  let nativePrompts = 0
  page.on('dialog', async (dialog) => {
    nativePrompts++
    await dialog.dismiss()
  })
  const dialog = await openEditor(page)
  const changedName = original.displayName + '改'
  await dialog.getByLabel('怎么称呼你').fill(changedName)
  const cancel = dialog.getByRole('button', { name: '取消', exact: true })
  await cancel.click()
  const confirmation = page.getByRole('alertdialog', { name: '放弃未保存的修改？' })
  await expect(confirmation).toBeVisible()
  await expect(confirmation.getByRole('button', { name: '继续编辑', exact: true })).toBeFocused()
  await confirmation.screenshot({ path: testInfo.outputPath('discard-confirmation.png') })
  await confirmation.getByRole('button', { name: '继续编辑', exact: true }).click()
  await expect(confirmation).not.toBeVisible()
  await expect(dialog.getByLabel('怎么称呼你')).toHaveValue(changedName)
  await expect(cancel).toBeFocused()
  await cancel.click()
  await confirmation.getByRole('button', { name: '继续编辑', exact: true }).press('Escape')
  await expect(confirmation).not.toBeVisible()
  await expect(dialog.getByLabel('怎么称呼你')).toHaveValue(changedName)
  await cancel.click()
  await confirmation.getByRole('button', { name: '放弃修改', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  expect(nativePrompts).toBe(0)
  expect((await (await page.request.get('/api/auth/me')).json()).displayName).toBe(
    original.displayName,
  )
})

test('320px 手机上头像控件和站内确认不横向溢出，焦点留在最上层', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const dialog = await openEditor(page)
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  expect(
    await dialog.getByRole('button', { name: '保存资料', exact: true }).evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return rect.top >= 0 && rect.bottom <= innerHeight
    }),
  ).toBe(true)
  const modes = dialog.getByRole('group', { name: '头像样式' }).getByRole('button')
  for (const button of await modes.all()) {
    expect(
      await button.evaluate((element) => element.getBoundingClientRect().height),
    ).toBeGreaterThanOrEqual(44)
  }
  await dialog.getByRole('button', { name: '照片头像', exact: true }).click()
  await dialog.locator('input[type=file]').setInputFiles(resolve('public/images/forest.jpg'))
  await expect(dialog.locator('.profile-avatar-preview img')).toBeVisible()
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await dialog.screenshot({ path: testInfo.outputPath('profile-photo-mobile.png') })
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', { name: '放弃未保存的修改？' })
  await expect(confirmation).toBeVisible()
  expect(await confirmation.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true,
  )
  await confirmation.getByRole('button', { name: '放弃修改', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(confirmation.getByRole('button', { name: '关闭', exact: true })).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('空照片不提交，头像和确认弹窗通过自动无障碍检查', async ({ page }) => {
  let writes = 0
  page.on('request', (request) => {
    if (request.method() === 'PATCH' && new URL(request.url()).pathname === '/api/profile') writes++
  })
  const dialog = await openEditor(page)
  await dialog.getByRole('button', { name: '照片头像', exact: true }).click()
  await dialog.getByRole('button', { name: '保存资料', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('请先选择一张照片')
  expect(writes).toBe(0)
  await dialog.getByRole('button', { name: '文字头像', exact: true }).click()
  expect((await new AxeBuilder({ page }).include('.profile-editor').analyze()).violations).toEqual(
    [],
  )
  await dialog.getByLabel('一句话介绍自己').fill('未保存的介绍')
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  expect(
    (await new AxeBuilder({ page }).include('.confirmation-modal').analyze()).violations,
  ).toEqual([])
})
