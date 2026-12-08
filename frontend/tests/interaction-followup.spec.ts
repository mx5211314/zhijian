import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { confirmPhotoReview } from './helpers/photo-review'
import { openAccessibility } from './helpers/accessibility'

const username = 'followup_' + randomUUID().slice(0, 8)
const password = 'Between2026!'
let circleId: number
async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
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
    displayName: '交互续查',
    invitation: '',
  })
  circleId = (
    await write(request, '/circles', { name: '周末的约定', description: '', coverKey: 'forest' })
  ).id
})
async function uploadPhoto(request: APIRequestContext) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const upload = await request.post('/api/media', {
    timeout: 30000,
    headers: { [csrf.headerName]: csrf.token },
    multipart: {
      file: {
        name: 'coast.jpg',
        mimeType: 'image/jpeg',
        buffer: readFileSync(resolve('public/images/coast.jpg')),
      },
    },
  })
  await expect(upload).toBeOK()
  return (await upload.json()).id as string
}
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
  await expect(editor.getByRole('region', { name: '记录照片', exact: true })).toHaveCount(0)
  return editor
}
async function fits(page: Page, root?: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
  if (root)
    expect(await root.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
}
async function touchable(control: Locator) {
  const box = (await control.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
}
async function inWritingArea(control: Locator) {
  await expect
    .poll(() =>
      control.evaluate((node) => {
        const box = node.getBoundingClientRect()
        const area = node.closest('.composer-scroll')!.getBoundingClientRect()
        return box.top >= area.top && box.bottom <= area.bottom
      }),
    )
    .toBe(true)
}
async function photoEditor(page: Page) {
  const title = '照片说明-' + randomUUID().slice(0, 8)
  const mediaId = await uploadPhoto(page.request)
  const record = await write(page.request, '/posts', {
    kind: 'NOTE',
    visibility: 'SELF',
    title,
    body: '照片说明只在明确保存后更新记录。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [mediaId],
  })
  await ready(page, '/profile')
  const card = page.locator('[data-post-id="' + record.id + '"]')
  await card.locator('.post-more-menu > summary').click()
  await card.getByRole('button', { name: '编辑记录', exact: true }).click()
  const editor = page.locator('.composer-modal')
  await expect(
    editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }),
  ).toBeEnabled()
  await expect(editor.locator('.photo-caption-editor')).toHaveCount(1)
  return { editor, record, card }
}
async function activity(page: Page) {
  const item = await write(page.request, '/circles/' + circleId + '/activities', {
    title: '活动管理-' + randomUUID().slice(0, 8),
    description: '一起散步，走到河边。',
    location: '河边步道',
    startsAt: '2027-01-10T18:00:00+08:00',
    endsAt: '2027-01-10T20:00:00+08:00',
    requestKey: randomUUID(),
  })
  await ready(page, '/circles/' + circleId + '?tab=activities&activity=' + item.id)
  const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
  await expect(detail.getByRole('heading', { name: item.title, exact: true })).toBeVisible()
  return { detail, item }
}

for (const width of [320, 390, 430, 1440]) {
  test(width + 'px：日期字段紧跟入口，收起保留内容和焦点，草稿可继续', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 })
    const editor = await composer(page)
    const text = '可以继续的附加信息-' + randomUUID().slice(0, 8)
    await editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }).fill(text)
    const options = editor.locator('.composer-options')
    await options.locator('summary').click()
    await expect(options.locator('summary')).toHaveAttribute('aria-expanded', 'true')
    await options.locator('summary').press('Tab')
    await expect(
      editor.getByRole('textbox', { name: '标题（可以不写）', exact: true }),
    ).toBeFocused()
    await editor
      .getByRole('textbox', { name: '标题（可以不写）', exact: true })
      .fill('留住这一天-' + width)
    await options.getByRole('button', { name: '收起更多选项', exact: true }).click()
    await expect(options.locator('summary')).toBeFocused()
    await expect(options).not.toHaveAttribute('open')
    await inWritingArea(options.locator('summary'))
    const trigger = editor.locator('.composer-extra-trigger')
    await touchable(trigger)
    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const fields = editor.locator('.composer-extra-fields')
    expect(
      await trigger.evaluate((node) =>
        node.nextElementSibling?.classList.contains('composer-extra-fields'),
      ),
    ).toBe(true)
    await fields.getByLabel('事情发生的日期', { exact: true }).fill('2026-12-07')
    await fields.getByLabel('或模糊的时间', { exact: true }).fill('傍晚')
    await fields.getByLabel('地点（自愿填写）', { exact: true }).fill('河边步道')
    await fields.getByLabel('一起看过的链接', { exact: true }).fill('https://example.com/our-day')
    await fields.getByRole('button', { name: '收起日期、地点与链接', exact: true }).click()
    await expect(trigger).toBeFocused()
    await expect(trigger).toContainText('已填写 4 项')
    await inWritingArea(trigger)
    await trigger.press('Enter')
    await expect(fields.getByLabel('地点（自愿填写）', { exact: true })).toHaveValue('河边步道')
    if (width === 390 || width === 1440) {
      await editor.locator('.composer-scroll').evaluate((node) => {
        node.scrollTop = node.scrollHeight
      })
      await editor.screenshot({ path: info.outputPath('date-fields.png') })
    }
    await fields.getByLabel('地点（自愿填写）', { exact: true }).press('Escape')
    await expect(fields).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(editor).toBeVisible()
    await fits(page, editor.locator('.composer-scroll'))
    await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
    await expect(editor).not.toBeVisible()
    await ready(page, '/drafts')
    await page
      .locator('[data-draft-id]')
      .filter({ hasText: text })
      .getByRole('button', { name: '继续写', exact: true })
      .click()
    await expect(editor.getByLabel('事情发生的日期', { exact: true })).toHaveValue('2026-12-07')
    await expect(editor.getByLabel('一起看过的链接', { exact: true })).toHaveValue(
      'https://example.com/our-day',
    )
    await expect(editor.locator('.composer-extra-trigger')).toContainText('已填写 4 项')
    await editor.getByRole('button', { name: '关闭', exact: true }).click()
  })

  test(
    width + 'px：照片说明回车只完成说明，Escape 保留内容，明确保存才更新记录',
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 844 })
      const { editor, record } = await photoEditor(page)
      let submissions = 0
      page.on('request', (request) => {
        if (
          request.method() === 'PATCH' &&
          new URL(request.url()).pathname === '/api/posts/' + record.id
        )
          submissions++
      })
      const caption = editor.locator('.photo-caption-editor')
      const trigger = caption.locator('summary')
      await trigger.click()
      await trigger.press('Tab')
      const input = caption.getByRole('textbox', { name: '第1张照片说明', exact: true })
      await expect(input).toBeFocused()
      await touchable(input)
      await input.fill('海边的晚风')
      await input.press('Enter')
      await expect(editor).toBeVisible()
      await expect(caption).not.toHaveAttribute('open')
      await expect(trigger).toBeFocused()
      expect(submissions).toBe(0)
      await expect(editor.locator('.photo-caption-preview')).toHaveText('海边的晚风')
      await trigger.click()
      await input.fill('海边的晚风，还有你')
      await input.press('Escape')
      await expect(caption).not.toHaveAttribute('open')
      await expect(editor).toBeVisible()
      await trigger.click()
      await expect(input).toHaveValue('海边的晚风，还有你')
      await touchable(caption.getByRole('button', { name: '完成说明', exact: true }))
      if (width === 390)
        await editor
          .locator('.photo-organizer')
          .screenshot({ path: info.outputPath('photo-caption.png') })
      await caption.getByRole('button', { name: '完成说明', exact: true }).click()
      await expect(trigger).toBeFocused()
      const unchanged = await (await page.request.get('/api/posts/' + record.id)).json()
      expect(unchanged.post.images[0].caption ?? '').toBe('')
      await fits(page, editor.locator('.composer-scroll'))
      await editor.getByRole('button', { name: '保存修改', exact: true }).click()
      await expect(editor).not.toBeVisible()
      const saved = await (await page.request.get('/api/posts/' + record.id)).json()
      expect(saved.post.images[0].caption).toBe('海边的晚风，还有你')
      expect(submissions).toBe(1)
    },
  )

  test(width + 'px：活动管理分层退出，取消前可返回，收起后仍可编辑', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 })
    const { detail, item } = await activity(page)
    let cancellations = 0
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.endsWith('/' + item.id + '/cancel')) cancellations++
    })
    const menu = detail.locator('.activity-management-menu')
    const trigger = menu.locator('summary')
    await touchable(trigger)
    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await trigger.press('Tab')
    await expect(menu.getByRole('button', { name: '编辑活动', exact: true })).toBeFocused()
    await menu.getByRole('button', { name: '取消活动', exact: true }).click()
    const reason = menu.getByLabel('取消说明', { exact: false })
    await expect(reason).toBeFocused()
    await reason.fill('计划有变，先不要取消')
    await reason.press('Escape')
    await expect(reason).toHaveCount(0)
    const cancel = menu.getByRole('button', { name: '取消活动', exact: true })
    await expect(cancel).toBeFocused()
    await cancel.press('Escape')
    await expect(menu).not.toHaveAttribute('open')
    await expect(trigger).toBeFocused()
    await expect(detail).toBeVisible()
    await trigger.click()
    await menu.getByRole('button', { name: '取消活动', exact: true }).click()
    await menu.getByRole('button', { name: '继续取消活动', exact: true }).click()
    const confirmation = page.getByRole('alertdialog', { name: '取消这次约定？', exact: true })
    await confirmation.getByRole('button', { name: '保留约定', exact: true }).click()
    expect(cancellations).toBe(0)
    if (width === 390) await menu.screenshot({ path: info.outputPath('activity-management.png') })
    await menu.getByRole('button', { name: '收起活动管理', exact: true }).click()
    await expect(trigger).toBeFocused()
    await expect(trigger).toBeInViewport({ ratio: 1 })
    await fits(page, detail)
    await trigger.click()
    await menu.getByRole('button', { name: '编辑活动', exact: true }).click()
    await expect(
      page
        .getByRole('dialog', { name: '编辑这次约定', exact: true })
        .getByLabel('活动名称', { exact: true }),
    ).toHaveValue(item.title)
  })
}

test('提及搜索回车不发布，选择后与分层 Escape 都保留圈友并归还焦点', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await ready(page, '/circles/' + circleId)
  await page
    .locator('.circle-home-heading')
    .getByRole('button', { name: '记一件小事', exact: true })
    .click()
  const editor = page.locator('.composer-modal')
  await editor
    .getByRole('textbox', { name: '今天有什么想留住的？', exact: true })
    .fill('选择圈友时不能触发发布。')
  await editor.locator('.composer-options > summary').click()
  await page.route('**/api/circles/' + circleId + '/mentionable-members', (route) =>
    route.fulfill({
      json: [
        {
          user: { id: 90001, username: 'friend', displayName: '河边的朋友', avatarColor: 'sage' },
          role: 'MEMBER',
          joinedAt: '2026-12-07T00:00:00Z',
        },
      ],
    }),
  )
  let publications = 0
  await page.route(/\/api\/(posts|drafts\/\d+\/publish)$/, (route) => {
    if (route.request().method() === 'POST') {
      publications++
      return route.fulfill({ status: 409, json: { message: '不应执行发布' } })
    }
    return route.continue()
  })
  const picker = editor.locator('.mention-picker')
  const trigger = picker.getByRole('button', { name: /@圈友/ })
  await trigger.click()
  const search = picker.getByRole('textbox', { name: '搜索圈友', exact: true })
  await search.fill('河边')
  await search.press('Enter')
  await expect(search).toBeVisible()
  await expect(search).toBeFocused()
  expect(publications).toBe(0)
  await picker.getByRole('checkbox', { name: /河边的朋友/ }).check()
  await picker.getByRole('button', { name: '选好了', exact: true }).click()
  await expect(trigger).toBeFocused()
  await expect(trigger).toContainText('1/20')
  await trigger.click()
  await expect(picker.getByRole('checkbox', { name: /河边的朋友/ })).toBeChecked()
  await search.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(editor.locator('.composer-options')).toHaveAttribute('open')
  await trigger.press('Escape')
  await expect(editor.locator('.composer-options')).not.toHaveAttribute('open')
  await expect(editor).toBeVisible()
  expect(publications).toBe(0)
  expect(errors).toEqual([])
})

test('保存自定义模板和回车都只保存模板，不能冒泡触发整条记录发布', async ({ page }) => {
  const editor = await composer(page)
  await editor
    .getByRole('textbox', { name: '今天有什么想留住的？', exact: true })
    .fill('保存模板不能发布这段正文。')
  await editor.locator('.composer-options > summary').click()
  await editor.getByRole('button', { name: '邀请圈友一起写', exact: true }).click()
  await editor
    .getByRole('textbox', { name: '给这件事起个名字', exact: true })
    .fill('还没有决定发布的回忆')
  const picker = editor.getByRole('region', { name: '回忆创作模板', exact: true })
  await picker.getByRole('button', { name: '我的模板', exact: true }).click()
  const form = picker.locator('.memory-template-form')
  let publications = 0
  await page.route(/\/api\/(posts|drafts\/\d+\/publish)$/, (route) => {
    if (route.request().method() === 'POST') {
      publications++
      return route.fulfill({ status: 409, json: { message: '不应执行发布' } })
    }
    return route.continue()
  })
  await form.getByRole('textbox', { name: '模板名称', exact: true }).fill('散步提纲')
  await form.getByRole('textbox', { name: /问题 1/ }).fill('沿路看到了什么？')
  await form.getByRole('button', { name: '保存模板', exact: true }).click()
  await expect(picker.getByRole('button', { name: '散步提纲', exact: true })).toBeVisible()
  await form.getByRole('textbox', { name: '模板名称', exact: true }).fill('聚会提纲')
  await form.getByRole('textbox', { name: /问题 1/ }).fill('谁说了一句有趣的话？')
  await form.getByRole('textbox', { name: '模板名称', exact: true }).press('Enter')
  await expect(picker.getByRole('button', { name: '聚会提纲', exact: true })).toBeVisible()
  await expect(editor).toBeVisible()
  await expect(picker.getByRole('status')).toContainText('模板已保存在这台设备')
  expect(publications).toBe(0)
})

test('手机导入照片，完成说明后保存草稿，继续写时内容完整', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const editor = await composer(page)
  const body = '新照片和草稿-' + randomUUID().slice(0, 8)
  await editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true }).fill(body)
  const chooser = page.waitForEvent('filechooser')
  await editor.getByRole('button', { name: '相册', exact: true }).click()
  await (await chooser).setFiles(resolve('public/images/mountain.jpg'))
  await expect(editor.getByRole('region', { name: '记录照片', exact: true })).toBeVisible()
  const caption = editor.locator('.photo-caption-editor')
  await caption.locator('summary').click()
  await caption.getByRole('textbox', { name: '第1张照片说明', exact: true }).fill('山里的晨光')
  await caption.getByRole('button', { name: '完成说明', exact: true }).click()
  await confirmPhotoReview(editor)
  await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
  await expect(editor).not.toBeVisible()
  await ready(page, '/drafts')
  await page
    .locator('[data-draft-id]')
    .filter({ hasText: body })
    .getByRole('button', { name: '继续写', exact: true })
    .click()
  await expect(editor.locator('.photo-caption-preview')).toHaveText('山里的晨光')
  await editor.getByRole('button', { name: '关闭', exact: true }).click()
})

test.describe('真实触摸', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  test('照片说明完成与日期底部收起可触摸，焦点回到入口', async ({ page }) => {
    const { editor } = await photoEditor(page)
    const caption = editor.locator('.photo-caption-editor')
    await caption.locator('summary').tap()
    await caption
      .getByRole('textbox', { name: '第1张照片说明', exact: true })
      .fill('手指操作也方便')
    await caption.getByRole('button', { name: '完成说明', exact: true }).tap()
    await expect(caption.locator('summary')).toBeFocused()
    await editor.locator('.composer-extra-trigger').tap()
    await editor.getByLabel('地点（自愿填写）', { exact: true }).fill('山脚下')
    await editor.getByRole('button', { name: '收起日期、地点与链接', exact: true }).tap()
    await expect(editor.locator('.composer-extra-trigger')).toBeFocused()
    await inWritingArea(editor.locator('.composer-extra-trigger'))
    await fits(page, editor.locator('.composer-scroll'))
  })
})

for (const mode of ['大字高对比度', '系统字号和强制色']) {
  test('320px ' + mode + '：发布附加区、照片说明与活动管理可操作', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 })
    await ready(page)
    if (mode === '大字高对比度') {
      await openAccessibility(page)
      await page.getByLabel('大字和大按钮', { exact: false }).check()
      await page.getByLabel('高对比度', { exact: false }).check()
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
    } else {
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.fontSize = '200%'
        })
      })
      await page.emulateMedia({ forcedColors: 'active' })
    }
    const { editor } = await photoEditor(page)
    const caption = editor.locator('.photo-caption-editor')
    await caption.locator('summary').click()
    await touchable(caption.getByRole('textbox', { name: '第1张照片说明', exact: true }))
    await caption.getByRole('button', { name: '完成说明', exact: true }).click()
    await editor.locator('.composer-extra-trigger').click()
    await fits(page, editor.locator('.composer-scroll'))
    const audit = await new AxeBuilder({ page })
      .include('.photo-organizer')
      .include('.composer-extra-section')
      .analyze()
    expect(audit.violations).toEqual([])
    await editor.getByRole('button', { name: '关闭', exact: true }).click()
    const { detail } = await activity(page)
    await detail.locator('.activity-management-menu > summary').click()
    await fits(page, detail)
    const activityAudit = await new AxeBuilder({ page })
      .include('.activity-management-menu')
      .analyze()
    expect(activityAudit.violations).toEqual([])
    await detail.getByRole('button', { name: '收起活动管理', exact: true }).click()
  })
}
