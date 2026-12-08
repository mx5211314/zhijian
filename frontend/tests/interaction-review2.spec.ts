import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { openAccessibility } from './helpers/accessibility'
import { confirmPhotoReview } from './helpers/photo-review'

const username = 'review2_' + randomUUID().slice(0, 8)
const password = 'ReviewAgain2026!'
async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
    timeout: 30000,
  })
  await expect(response).toBeOK()
  return response.json()
}
test.beforeAll(async ({ request }) => {
  expect((await (await request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(request, '/auth/register', {
    username,
    password,
    confirmPassword: password,
    displayName: '再次细查',
    invitation: '',
  })
})
test.beforeEach(async ({ page }) => {
  await write(page.request, '/auth/login', { username, password })
})
async function ready(page: Page, path = '/') {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function composer(page: Page) {
  await ready(page)
  await page
    .locator('.quick-composer')
    .getByRole('button', { name: '记一件小事', exact: true })
    .click()
  const editor = page.locator('.composer-modal')
  await expect(
    editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }),
  ).toBeEnabled()
  return editor
}
async function photoEditor(page: Page, count = 1) {
  const imageIds: string[] = []
  for (let index = 0; index < count; index++) {
    const csrf = await (await page.request.get('/api/auth/csrf')).json()
    const upload = await page.request.post('/api/media', {
      headers: { [csrf.headerName]: csrf.token },
      timeout: 30000,
      multipart: {
        file: {
          name: 'coast.jpg',
          mimeType: 'image/jpeg',
          buffer: readFileSync(resolve('public/images/coast.jpg')),
        },
      },
    })
    await expect(upload).toBeOK()
    imageIds.push((await upload.json()).id)
  }
  const record = await write(page.request, '/posts', {
    kind: 'NOTE',
    visibility: 'SELF',
    title: '再查照片-' + randomUUID().slice(0, 8),
    body: '这段记录要等明确保存后才更新。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: imageIds,
  })
  await ready(page, '/profile')
  const card = page.locator('[data-post-id="' + record.id + '"]')
  await card.locator('.post-more-menu > summary').click()
  await card.getByRole('button', { name: '编辑记录', exact: true }).click()
  const editor = page.locator('.composer-modal')
  await expect(
    editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }),
  ).toBeEnabled()
  const light = editor.getByRole('region', { name: '照片轻编辑', exact: true })
  const select = light.getByRole('button', { name: '轻编辑第1张照片', exact: true })
  if (!(await light.locator('.photo-editor-workspace').count())) await select.click()
  await expect(light.locator('.photo-editor-loading')).toHaveCount(0)
  await expect
    .poll(() => light.locator('canvas').evaluate((node) => (node as HTMLCanvasElement).width))
    .toBeGreaterThan(300)
  return { editor, light, record }
}
async function fits(page: Page, region: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
  expect(await region.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
}
async function touchable(locator: Locator) {
  const box = (await locator.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
}

test('轻编辑文字按回车只编辑图片，不提交记录', async ({ page }) => {
  const { editor, light, record } = await photoEditor(page)
  let submissions = 0
  await page.route('**/api/posts/' + record.id, (route) => {
    if (route.request().method() === 'PATCH') {
      submissions++
      return route.fulfill({ status: 409, json: { message: '不应提交记录' } })
    }
    return route.continue()
  })
  await light.getByRole('button', { name: '文字', exact: true }).click()
  await light.getByRole('textbox', { name: '文字说明', exact: true }).fill('这是照片标注')
  await light.getByRole('textbox', { name: '文字说明', exact: true }).press('Enter')
  await expect(editor).not.toHaveAttribute('aria-busy', 'true')
  await page.waitForTimeout(350)
  expect(submissions).toBe(0)
  await expect(editor).toBeVisible()
})

test('同一照片再次选择保留未确认的旋转', async ({ page }) => {
  const { light } = await photoEditor(page)
  const originalHeight = await light
    .locator('canvas')
    .evaluate((node) => (node as HTMLCanvasElement).height)
  await light.getByRole('button', { name: '顺时针旋转 90 度', exact: true }).click()
  await expect(light.getByRole('button', { name: '撤销', exact: true })).toBeEnabled()
  await light.getByRole('button', { name: '轻编辑第1张照片', exact: true }).click()
  await expect(light.getByRole('button', { name: '撤销', exact: true })).toBeEnabled()
  await expect(light.locator('canvas')).toHaveJSProperty('width', originalHeight)
})

test('切换照片可取消或确认，未确认调整不会悄悄丢掉', async ({ page }) => {
  const { light } = await photoEditor(page, 2)
  await light.getByRole('button', { name: '顺时针旋转 90 度', exact: true }).click()
  await light.getByRole('button', { name: '轻编辑第2张照片', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', {
    name: '切换照片前还有未确认的调整',
    exact: true,
  })
  await confirmation.getByRole('button', { name: '继续调整', exact: true }).click()
  await expect(light.getByRole('button', { name: '轻编辑第1张照片', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(light.getByRole('button', { name: '撤销', exact: true })).toBeEnabled()
  await light.getByRole('button', { name: '轻编辑第2张照片', exact: true }).click()
  await confirmation.getByRole('button', { name: '放弃调整并切换', exact: true }).click()
  await expect(light.getByRole('region', { name: '编辑第2张照片', exact: true })).toBeVisible()
  await expect(light.getByRole('button', { name: '撤销', exact: true })).toBeDisabled()
})

test('确认后的照片替换可保存到记录，原图只在明确保存后更新', async ({ page }) => {
  const { editor, light, record } = await photoEditor(page)
  await light.getByRole('button', { name: '顺时针旋转 90 度', exact: true }).click()
  await light.getByRole('button', { name: '发布前对比', exact: true }).click()
  await light.getByRole('button', { name: '确认并替换照片', exact: true }).click()
  await expect(light.locator('.photo-editor-workspace')).toHaveCount(0)
  await confirmPhotoReview(editor)
  await editor.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(editor).not.toBeVisible()
  const saved = (await (await page.request.get('/api/posts/' + record.id)).json()).post
  expect(saved.images).toHaveLength(1)
  expect(saved.images[0].id).not.toBe(record.images[0].id)
  expect(saved.images[0].width).toBe(record.images[0].height)
  expect(saved.images[0].height).toBe(record.images[0].width)
  await expect(await page.request.get(saved.images[0].url)).toBeOK()
})

test('移除最后一张正在编辑的照片后恢复，保存仍可用', async ({ page }) => {
  const { editor, light } = await photoEditor(page)
  await light.getByRole('button', { name: '顺时针旋转 90 度', exact: true }).click()
  const organizer = editor.getByRole('region', { name: '照片顺序与说明', exact: true })
  await organizer.getByRole('button', { name: '移除照片', exact: true }).click()
  await expect(light).toHaveCount(0)
  await organizer.getByRole('button', { name: '恢复第1张照片', exact: true }).click()
  await expect(light).toBeVisible()
  await expect(light.locator('.photo-editor-workspace')).toHaveCount(0)
  await editor.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(editor).not.toBeVisible()
})

test('智能整理收起再展开保留手动摘要', async ({ page }) => {
  const editor = await composer(page)
  await editor
    .getByRole('textbox', { name: '今天有什么想留住的？', exact: true })
    .fill('今天沿着河边散步。大家聊起以前一起旅行的故事。')
  await editor.locator('.composer-options > summary').click()
  const smart = editor.getByRole('region', { name: '智能整理', exact: true })
  await smart.locator('.smart-toggle').click()
  const summary = smart.getByRole('textbox', { name: '候选摘要 · 待确认', exact: true })
  await expect(summary).toBeVisible()
  await summary.fill('我自己改过、还没有确认的摘要。')
  await smart.locator('.smart-toggle').click()
  await smart.locator('.smart-toggle').click()
  await expect(summary).toHaveValue('我自己改过、还没有确认的摘要。')
  await page.waitForTimeout(400)
  await expect(summary).toHaveValue('我自己改过、还没有确认的摘要。')
})

for (const width of [320, 390, 430, 1440]) {
  test(width + 'px：照片对比分层返回，收起保留调整且保存前引导确认', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 })
    const { editor, light, record } = await photoEditor(page)
    let submissions = 0
    page.on('request', (request) => {
      if (
        request.method() === 'PATCH' &&
        new URL(request.url()).pathname === '/api/posts/' + record.id
      )
        submissions++
    })
    const originalHeight = await light
      .locator('canvas')
      .evaluate((node) => (node as HTMLCanvasElement).height)
    await light.getByRole('button', { name: '顺时针旋转 90 度', exact: true }).click()
    await light.getByRole('button', { name: '发布前对比', exact: true }).click()
    await light.getByRole('button', { name: '返回调整', exact: true }).press('Escape')
    await expect(light.locator('.photo-editor-comparison')).toHaveCount(0)
    await expect(light.getByRole('button', { name: '发布前对比', exact: true })).toBeFocused()
    await light.getByRole('button', { name: '收起照片编辑', exact: true }).click()
    await expect(light.locator('.photo-editor-workspace')).not.toBeVisible()
    const select = light.getByRole('button', { name: '轻编辑第1张照片', exact: true })
    await expect(select).toBeFocused()
    await select.click()
    await expect(light.locator('canvas')).toHaveJSProperty('width', originalHeight)
    await light.getByRole('button', { name: '收起照片编辑', exact: true }).click()
    await editor.getByRole('button', { name: '保存修改', exact: true }).click()
    await expect(light.locator('.photo-editor-comparison')).toBeVisible()
    await expect(light.getByRole('button', { name: '确认并替换照片', exact: true })).toBeFocused()
    expect(submissions).toBe(0)
    for (const name of ['返回调整', '确认并替换照片', '收起照片编辑'])
      await touchable(light.getByRole('button', { name, exact: true }))
    await fits(page, editor.locator('.composer-scroll'))
    if (width === 390 || width === 1440)
      await light.screenshot({ path: info.outputPath('photo-comparison.png') })
    const old = await (await page.request.get('/api/posts/' + record.id)).json()
    expect(old.post.images[0].id).toBe(record.images[0].id)
    await light.getByRole('button', { name: '确认并替换照片', exact: true }).click()
    await expect(light.locator('.photo-editor-workspace')).toHaveCount(0)
    await expect(editor.locator('[data-organizer-photo]')).toHaveCount(1)
    expect(
      await editor.locator('[data-organizer-photo]').getAttribute('data-organizer-photo'),
    ).not.toBe(record.images[0].id)
    expect(submissions).toBe(0)
    const stillOriginal = await (await page.request.get('/api/posts/' + record.id)).json()
    expect(stillOriginal.post.images[0].id).toBe(record.images[0].id)
  })

  test(width + 'px：摘要和模板管理收起可返回，未确认输入保留', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 })
    const editor = await composer(page)
    const body = editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true })
    await body.fill('今天在山脚相聚。很久没有这样认真听大家讲近况。')
    await editor.locator('.composer-options > summary').click()
    const smart = editor.getByRole('region', { name: '智能整理', exact: true })
    await smart.locator('.smart-toggle').click()
    const summary = smart.getByRole('textbox', { name: '候选摘要 · 待确认', exact: true })
    await expect(summary).toBeVisible()
    await summary.fill('还没确认加入正文的摘要。')
    await summary.press('Escape')
    await expect(smart.locator('.smart-toggle')).toBeFocused()
    await expect(editor.locator('.composer-options')).toHaveAttribute('open')
    await smart.locator('.smart-toggle').click()
    await expect(summary).toHaveValue('还没确认加入正文的摘要。')
    await body.fill('正文继续写了新的近况。')
    await expect(smart).toContainText('正文已变化，手动修改的摘要已保留')
    await expect(summary).toHaveValue('还没确认加入正文的摘要。')
    await touchable(smart.getByRole('button', { name: '收起智能整理', exact: true }))
    if (width === 390) await smart.screenshot({ path: info.outputPath('summary-return.png') })
    await smart.getByRole('button', { name: '收起智能整理', exact: true }).click()
    await smart.locator('.smart-toggle').click()
    await smart.getByRole('button', { name: '丢弃摘要', exact: true }).click()
    await smart.getByRole('button', { name: '收起智能整理', exact: true }).click()
    await smart.locator('.smart-toggle').click()
    await expect(summary).toHaveCount(0)
    await editor.getByRole('button', { name: '邀请圈友一起写', exact: true }).click()
    const picker = editor.getByRole('region', { name: '回忆创作模板', exact: true })
    const manager = picker.getByRole('region', { name: '管理自定义模板', exact: true })
    await picker.getByRole('button', { name: '我的模板', exact: true }).click()
    await manager.getByRole('textbox', { name: '模板名称', exact: true }).fill('下一次相聚')
    await manager.getByRole('textbox', { name: /问题 1/ }).fill('谁又长大了一点？')
    await manager.getByRole('textbox', { name: '模板名称', exact: true }).press('Escape')
    await expect(manager).toHaveCount(0)
    await expect(picker.getByRole('button', { name: '我的模板', exact: true })).toBeFocused()
    await expect(editor.locator('.composer-options')).toHaveAttribute('open')
    await picker.getByRole('button', { name: '我的模板', exact: true }).click()
    await expect(manager.getByRole('textbox', { name: '模板名称', exact: true })).toHaveValue(
      '下一次相聚',
    )
    await touchable(manager.getByRole('button', { name: '收起模板管理', exact: true }))
    await manager.getByRole('button', { name: '收起模板管理', exact: true }).click()
    await fits(page, editor.locator('.composer-scroll'))
  })
}

test('画布触摸中断不形成调整，关闭未确认调整可返回继续', async ({ page }) => {
  const { editor, light } = await photoEditor(page)
  await light.locator('canvas').scrollIntoViewIfNeeded()
  const box = (await light.locator('canvas').boundingBox())!
  await page.mouse.move(box.x + 20, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + 60, box.y + 60)
  await light.locator('canvas').dispatchEvent('pointercancel', {
    pointerId: 1,
    pointerType: 'mouse',
    clientX: box.x + 60,
    clientY: box.y + 60,
  })
  await page.mouse.up()
  await expect(light.getByRole('button', { name: '撤销', exact: true })).toBeDisabled()
  await light.getByRole('button', { name: '顺时针旋转 90 度', exact: true }).click()
  await editor.getByRole('button', { name: '关闭', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', { name: '还有未保存的修改', exact: true })
  await expect(confirmation).toContainText('关闭会放弃这些调整')
  await confirmation.getByRole('button', { name: '继续编辑', exact: true }).click()
  await expect(light.getByRole('button', { name: '撤销', exact: true })).toBeEnabled()
  await expect(editor).toBeVisible()
})

test('导出失败保留对比和旋转，重复确认不会重复替换', async ({ page }) => {
  const { editor, light } = await photoEditor(page)
  await light.getByRole('button', { name: '顺时针旋转 90 度', exact: true }).click()
  await light.getByRole('button', { name: '发布前对比', exact: true }).click()
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      HTMLCanvasElement.prototype.toBlob = original
      setTimeout(() => callback(null), 250)
      void args
    }
  })
  await light.getByRole('button', { name: '确认并替换照片', exact: true }).click()
  await expect(light.getByRole('alert')).toContainText('导出失败')
  await expect(light.locator('.photo-editor-comparison')).toBeVisible()
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      HTMLCanvasElement.prototype.toBlob = original
      const canvas = this
      setTimeout(() => original.call(canvas, callback, ...args), 250)
    }
  })
  const confirm = light.getByRole('button', { name: '确认并替换照片', exact: true })
  await confirm.click()
  await expect(light.getByRole('button', { name: '正在暂存调整…', exact: true })).toBeDisabled()
  await expect(editor.getByRole('button', { name: '保存修改', exact: true })).toBeDisabled()
  await expect(light.locator('.photo-editor-workspace')).toHaveCount(0)
  await expect(editor.locator('[data-organizer-photo]')).toHaveCount(1)
})

for (const mode of ['大字高对比度', '系统字号与强制色']) {
  test('320px ' + mode + '：轻编辑与智能整理布局可用', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 })
    if (mode === '系统字号与强制色') {
      await page.addInitScript(() =>
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.fontSize = '200%'
        }),
      )
      await page.emulateMedia({ forcedColors: 'active' })
    }
    if (mode === '大字高对比度') {
      await ready(page)
      await openAccessibility(page)
      await page.getByLabel('大字和大按钮', { exact: false }).check()
      await page.getByLabel('高对比度', { exact: false }).check()
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
    }
    const { editor, light } = await photoEditor(page)
    for (const name of ['裁剪', '文字', '顺时针旋转 90 度'])
      await touchable(light.getByRole('button', { name, exact: true }))
    await fits(page, light)
    await editor.locator('.composer-options > summary').click()
    await editor.locator('.smart-toggle').click()
    await fits(page, editor.locator('.composer-scroll'))
    const audit = await new AxeBuilder({ page })
      .include('.photo-light-edit')
      .include('.smart-organization')
      .analyze()
    expect(audit.violations).toEqual([])
  })
}

test('智能整理确认摘要后不自动重新出现，继续改正文后可以生成新摘要', async ({ page }) => {
  const editor = await composer(page)
  const body = editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true })
  await body.fill('今天一起去河边散步。大家说起下一次相聚。')
  await editor.locator('.composer-options > summary').click()
  const smart = editor.getByRole('region', { name: '智能整理', exact: true })
  await smart.locator('.smart-toggle').click()
  const summary = smart.getByRole('textbox', { name: '候选摘要 · 待确认', exact: true })
  await expect(summary).toBeVisible()
  await summary.fill('这段摘要只确认一次。')
  await smart.getByRole('button', { name: '确认将摘要加入正文', exact: true }).click()
  await expect(body).toHaveValue(
    '今天一起去河边散步。大家说起下一次相聚。\n\n摘要：这段摘要只确认一次。',
  )
  await page.waitForTimeout(450)
  await expect(summary).toHaveCount(0)
  await smart.getByRole('button', { name: '收起智能整理', exact: true }).click()
  await smart.locator('.smart-toggle').click()
  await page.waitForTimeout(350)
  await expect(summary).toHaveCount(0)
  await body.fill((await body.inputValue()) + '\n又补充了一件事情。')
  await expect(summary).toBeVisible()
})

for (const width of [320, 390, 430, 1440]) {
  test(width + 'px：逐题填写时加入摘要，再答问题仍保留新文字', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const editor = await composer(page)
    await editor.locator('.composer-options > summary').click()
    await editor.getByRole('button', { name: '邀请圈友一起写', exact: true }).click()
    const picker = editor.getByRole('region', { name: '回忆创作模板', exact: true })
    await picker.getByRole('button', { name: '旅行记录', exact: true }).click()
    await picker
      .getByRole('textbox', { name: '从哪里出发、什么时候出发？', exact: true })
      .fill('早上从家里出发。')
    const smart = editor.getByRole('region', { name: '智能整理', exact: true })
    await smart.locator('.smart-toggle').click()
    const summary = smart.getByRole('textbox', { name: '候选摘要 · 待确认', exact: true })
    await expect(summary).toBeVisible()
    await summary.fill('刚刚确认的新内容不能丢。')
    await smart.getByRole('button', { name: '确认将摘要加入正文', exact: true }).click()
    await picker.getByRole('textbox', { name: '和谁一起去？', exact: true }).fill('和朋友一起去。')
    await picker.getByRole('button', { name: '自由编辑完整正文', exact: true }).click()
    const body = editor.getByRole('textbox', {
      name: '从你的视角开始，朋友可以接着补充',
      exact: true,
    })
    await expect(body).toHaveValue(/摘要：刚刚确认的新内容不能丢。/)
    await expect(body).toHaveValue(/和朋友一起去。/)
    await fits(page, editor.locator('.composer-scroll'))
  })
}

test('逐题填写后切回自己先记，完整正文仍能继续编辑', async ({ page }) => {
  const editor = await composer(page)
  await editor.locator('.composer-options > summary').click()
  await editor.getByRole('button', { name: '邀请圈友一起写', exact: true }).click()
  const picker = editor.getByRole('region', { name: '回忆创作模板', exact: true })
  await picker.getByRole('button', { name: '旅行记录', exact: true }).click()
  const answer = picker.getByRole('textbox', { name: '从哪里出发、什么时候出发？', exact: true })
  await answer.fill('周六出发，')
  await answer.press('End')
  await answer.press('Space')
  await expect(answer).toHaveValue('周六出发， ')
  await editor.getByRole('button', { name: '自己先记', exact: true }).click()
  const body = editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true })
  await expect(body).toBeVisible()
  await expect(body).toHaveValue(/周六出发，/)
  await body.fill((await body.inputValue()) + '\n继续写下新的记忆。')
  await expect(body).toHaveValue(/继续写下新的记忆。/)
})

test('照片替换暂存失败后刷新，恢复原照片和等待期间正文', async ({ page }) => {
  const { editor, light, record } = await photoEditor(page)
  await light.getByRole('button', { name: '顺时针旋转 90 度', exact: true }).click()
  await light.getByRole('button', { name: '发布前对比', exact: true }).click()
  const bodyText = '暂存失败等待期间继续输入的正文-' + randomUUID().slice(0, 8)
  await page.evaluate((text) => {
    const original = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, ...args) {
      const request = original.call(this, value, ...args)
      if (
        this.name === 'drafts' &&
        value.photos?.some((photo: { name: string }) => photo.name.endsWith('-编辑.png'))
      ) {
        IDBObjectStore.prototype.put = original
        const body = document.querySelector<HTMLTextAreaElement>(
          '.composer-modal .composer-fields > label > textarea',
        )!
        body.value = text
        body.dispatchEvent(new Event('input', { bubbles: true }))
        this.transaction.abort()
      }
      return request
    }
  }, bodyText)
  await light.getByRole('button', { name: '确认并替换照片', exact: true }).click()
  await expect(light.getByRole('alert')).toContainText('编辑结果未能暂存')
  await expect(
    editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }),
  ).toHaveValue(bodyText)
  await page.reload()
  await ready(page, '/drafts')
  const local = page.locator('[data-local-draft-id]').filter({ hasText: bodyText })
  await local.getByRole('button', { name: '恢复并继续写', exact: true }).click()
  await expect(
    editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }),
  ).toHaveValue(bodyText)
  await expect(editor.locator('[data-organizer-photo]')).toHaveAttribute(
    'data-organizer-photo',
    record.images[0].id,
  )
  await expect(light.locator('.photo-editor-workspace')).toHaveCount(0)
})

test.describe('真实手机触摸', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  test('触摸旋转、对比与底部收起，回到原照片继续编辑', async ({ page }) => {
    const { editor, light } = await photoEditor(page)
    const select = light.getByRole('button', { name: '轻编辑第1张照片', exact: true })
    await light.getByRole('button', { name: '顺时针旋转 90 度', exact: true }).tap()
    await light.getByRole('button', { name: '发布前对比', exact: true }).tap()
    await light.getByRole('button', { name: '收起照片编辑', exact: true }).tap()
    await expect(select).toBeFocused()
    await select.tap()
    await expect(light.locator('.photo-editor-comparison')).toBeVisible()
    await light.getByRole('button', { name: '返回调整', exact: true }).tap()
    await expect(light.locator('.photo-editor-comparison')).toHaveCount(0)
    await expect(light.getByRole('button', { name: '撤销', exact: true })).toBeEnabled()
    await fits(page, editor.locator('.composer-scroll'))
  })

  test('滚动去点按钮时取消旧输入的延迟定位，缩小视口后文字仍可见', async ({ page }) => {
    const { editor, light } = await photoEditor(page)
    const body = editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true })
    const rotate = light.getByRole('button', { name: '顺时针旋转 90 度', exact: true })
    await rotate.scrollIntoViewIfNeeded()
    await body.evaluate((node) => (node as HTMLElement).focus({ preventScroll: true }))
    const before = await editor.locator('.composer-scroll').evaluate((node) => node.scrollTop)
    await rotate.dispatchEvent('pointerdown', { pointerId: 3, pointerType: 'touch' })
    await page.waitForTimeout(120)
    expect(await editor.locator('.composer-scroll').evaluate((node) => node.scrollTop)).toBe(before)
    await page.setViewportSize({ width: 320, height: 360 })
    await body.focus()
    await expect
      .poll(() =>
        body.evaluate((node) => {
          const bounds = node.getBoundingClientRect(),
            area = node.closest('.composer-scroll')!.getBoundingClientRect()
          return bounds.top >= area.top - 1 && bounds.bottom <= area.bottom + 1
        }),
      )
      .toBe(true)
    const footer = (await editor.locator('.composer-actions').boundingBox())!
    expect(footer.y + footer.height).toBeLessThanOrEqual(361)
    await fits(page, editor.locator('.composer-scroll'))
  })
})
