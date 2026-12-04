import { test, expect, type Page, type APIRequestContext, type Locator } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'

async function write(
  request: APIRequestContext,
  path: string,
  data: unknown,
  method: 'post' | 'patch' = 'post',
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method]('/api' + path, {
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  await expect(response).toBeOK()
  return response.json()
}
async function openEditor(page: Page) {
  const circle = await write(page.request, '/circles', {
    name: '活动表单-' + randomUUID().slice(0, 8),
    description: '',
    coverKey: 'forest',
  })
  await page.goto('/circles/' + circle.id)
  await page
    .getByRole('group', { name: '圈子主要内容', exact: true })
    .getByRole('button', { name: '活动', exact: true })
    .click()
  await page.getByRole('button', { name: '发起活动', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '约一次见面', exact: true })
  await expect(editor).toBeVisible()
  return { circle, editor }
}
async function fillValid(editor: Locator, title = '下次一起吃饭') {
  await editor.getByRole('textbox', { name: '活动名称', exact: true }).fill(title)
  await editor.getByLabel('开始时间', { exact: true }).fill('2027-01-10T18:00')
  await editor.getByLabel('结束时间', { exact: true }).fill('2027-01-10T20:00')
}
async function editAgain(page: Page) {
  const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
  await detail.locator('.activity-management-menu > summary').click()
  await detail.getByRole('button', { name: '编辑活动', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '编辑这次约定', exact: true })
  await expect(editor).toBeVisible()
  return editor
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5207')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, '/auth/login', { username: 'demo', password: 'Between2026!' })
})

test('桌面与手机共同回忆使用书页图标，路由和文字保持原义', async ({ page }) => {
  await page.goto('/')
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const link = page.locator(
      width < 500 ? '.mobile-nav a[href="/memories"]' : '.sidebar a[href="/memories"]',
    )
    await expect(link).toBeVisible()
    await expect(link).toContainText(width < 500 ? '回忆' : '共同回忆')
    await expect(link.locator('svg.lucide-book-open')).toHaveCount(1)
    await expect(link.locator('svg.lucide-image')).toHaveCount(0)
    await link.click()
    await expect(page).toHaveURL(new RegExp('/memories$'))
    await expect(link).toHaveAttribute('aria-current', 'page')
  }
})

test('三个必填项统一标记，空白与缺失逐项提示且不请求保存接口', async ({ page }) => {
  const { editor } = await openEditor(page)
  const title = editor.getByRole('textbox', { name: '活动名称', exact: true })
  const start = editor.getByLabel('开始时间', { exact: true })
  const end = editor.getByLabel('结束时间', { exact: true })
  await expect(editor.getByText('标有 * 的为必填项，其余为选填。', { exact: true })).toBeVisible()
  for (const input of [title, start, end]) {
    await expect(input).toHaveAttribute('required', '')
    await expect(input.locator('..').locator('.field-label')).toContainText('*')
    await expect(input).toHaveAttribute('aria-invalid', 'false')
  }
  await expect(
    editor.getByRole('button', { name: '设置报名截止时间', exact: false }),
  ).toHaveAttribute('aria-expanded', 'false')
  await expect(editor.locator('.activity-deadline-settings input')).toBeHidden()
  let writes = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/activities'))
      writes++
  })
  await title.fill('   ')
  await start.fill('')
  await end.fill('')
  await editor.getByRole('button', { name: '发起活动', exact: true }).click()
  await expect(title).toBeFocused()
  for (const input of [title, start, end]) {
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    const id = await input.getAttribute('aria-describedby')
    expect(id).toBeTruthy()
    await expect(input.locator('..').locator('.field-error')).toHaveAttribute('id', id!)
  }
  await fillValid(editor)
  await expect(editor.locator('[aria-invalid="true"]')).toHaveCount(0)
  await expect(editor.locator('.field-error')).toHaveCount(0)
  expect(writes).toBe(0)
})

for (const touch of [false, true])
  test.describe(touch ? '触摸' : '鼠标键盘', () => {
    test.use({ hasTouch: touch, isMobile: touch })
    test('四档宽度及大字模式：错误紧邻结束时间，焦点可见且无横向溢出', async ({ page }, info) => {
      test.setTimeout(120000)
      const { editor } = await openEditor(page)
      await fillValid(editor)
      const end = editor.getByLabel('结束时间', { exact: true })
      const submit = editor.getByRole('button', { name: '发起活动', exact: true })
      const measures = []
      for (const large of [false, true]) {
        await page.evaluate(
          (value) =>
            document.documentElement.toggleAttribute('data-accessibility-large-text', value),
          large,
        )
        for (const width of [320, 390, 430, 1440]) {
          await page.setViewportSize({ width, height: 900 })
          await end.fill('2027-01-10T17:00')
          if (touch) await submit.tap()
          else await submit.click()
          await expect(end).toBeFocused()
          await expect(end).toHaveAttribute('aria-invalid', 'true')
          const error = end.locator('..').locator('.field-error')
          await expect(error).toHaveText('结束时间应晚于开始时间。')
          const inputBox = (await end.boundingBox())!
          const errorBox = (await error.boundingBox())!
          expect(inputBox.y).toBeGreaterThanOrEqual(0)
          expect(errorBox.y + errorBox.height).toBeLessThanOrEqual(900)
          expect(errorBox.y).toBeGreaterThanOrEqual(inputBox.y + inputBox.height - 1)
          expect(errorBox.y - inputBox.y - inputBox.height).toBeLessThan(20)
          expect(await editor.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(
            true,
          )
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          ).toBe(true)
          const toggle = editor.getByRole('button', { name: '设置报名截止时间', exact: false })
          expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44)
          measures.push({ width, large, touch, inputBox, errorBox })
          if (!large && !touch && width === 390)
            await page.screenshot({ path: info.outputPath('activity-error-mobile.png') })
          await end.fill('2027-01-10T20:00')
          await expect(end).toHaveAttribute('aria-invalid', 'false')
          await expect(error).toHaveCount(0)
        }
      }
      await page.emulateMedia({ forcedColors: 'active' })
      await end.fill('2027-01-10T17:00')
      await submit.click()
      await expect(end).toBeFocused()
      expect(await end.evaluate((node) => getComputedStyle(node).outlineStyle)).not.toBe('none')
      await info.attach('错误定位四档测量', {
        body: JSON.stringify(measures),
        contentType: 'application/json',
      })
    })
  })

test('开始时间联动结束及截止，隐藏的截止错误会展开并定位', async ({ page }) => {
  const { editor } = await openEditor(page)
  await fillValid(editor)
  const start = editor.getByLabel('开始时间', { exact: true })
  const end = editor.getByLabel('结束时间', { exact: true })
  const toggle = editor.getByRole('button', { name: '设置报名截止时间', exact: false })
  await toggle.click()
  const deadline = editor.getByLabel('报名截止时间 选填', { exact: true })
  await deadline.fill('2027-01-10T19:00')
  await toggle.click()
  await editor.getByRole('button', { name: '发起活动', exact: true }).click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(deadline).toBeFocused()
  await expect(deadline.locator('..').locator('.field-error')).toHaveText(
    '报名截止不能晚于开始时间。',
  )
  await deadline.fill('2027-01-10T17:00')
  await expect(deadline).toHaveAttribute('aria-invalid', 'false')
  await start.fill('2027-01-10T16:00')
  await expect(deadline).toHaveAttribute('aria-invalid', 'true')
  await start.fill('2027-01-10T21:00')
  await expect(deadline).toHaveAttribute('aria-invalid', 'false')
  await expect(end.locator('..').locator('.field-error')).toHaveText('结束时间应晚于开始时间。')
  await start.fill('2027-01-10T18:00')
  await end.fill('2027-01-18T18:00')
  await expect(end.locator('..').locator('.field-error')).toHaveText('一次活动最多安排 7 天。')
  await end.fill('2027-01-17T18:00')
  await expect(end).toHaveAttribute('aria-invalid', 'false')
  await start.fill('1999-01-10T18:00')
  await expect(start).toHaveAttribute('aria-invalid', 'true')
  await start.fill('2027-01-10T18:00')
  await end.fill('2027-01-10T20:00')
  await expect(editor.locator('[aria-invalid="true"]')).toHaveCount(0)
})

test('报名截止支持键盘展开、收起保留、编辑回填及清空保存', async ({ page }, info) => {
  const { editor, circle } = await openEditor(page)
  await fillValid(editor)
  const toggle = editor.getByRole('button', { name: '设置报名截止时间', exact: false })
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Tab')
  const deadline = editor.getByLabel('报名截止时间 选填', { exact: true })
  await expect(deadline).toBeFocused()
  await deadline.fill('2027-01-10T17:00')
  await toggle.click()
  await expect(toggle).toContainText('已设置')
  await expect(deadline).toHaveValue('2027-01-10T17:00')
  await editor.getByRole('button', { name: '发起活动', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
  await expect(detail).toContainText('报名截止（北京时间）：2027-01-10 17:00')
  const edit = await editAgain(page)
  await expect(
    edit.getByRole('button', { name: '设置报名截止时间', exact: false }),
  ).toHaveAttribute('aria-expanded', 'true')
  const restored = edit.getByLabel('报名截止时间 选填', { exact: true })
  await expect(restored).toHaveValue('2027-01-10T17:00')
  await restored.fill('')
  await edit.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(detail.getByText(/报名截止（北京时间）/)).toHaveCount(0)
  const list = await (await page.request.get('/api/circles/' + circle.id + '/activities')).json()
  expect(list.items).toHaveLength(1)
  expect(list.items[0].registrationDeadline ?? null).toBeNull()
  const again = await editAgain(page)
  await expect(
    again.getByRole('button', { name: '设置报名截止时间', exact: false }),
  ).toHaveAttribute('aria-expanded', 'false')
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.screenshot({ path: info.outputPath('activity-form-desktop.png') })
  expect(
    (
      await new AxeBuilder({ page })
        .include('dialog[open]')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze()
    ).violations,
  ).toEqual([])
})

test('三态报名只给实际选中状态显示勾，撤回后全部恢复文字', async ({ page }) => {
  const { editor } = await openEditor(page)
  await fillValid(editor)
  await editor.getByRole('button', { name: '发起活动', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
  const options = detail.getByRole('group', { name: '回复参加状态', exact: true })
  await expect(options.locator('svg')).toHaveCount(0)
  for (const name of ['参加', '待定', '不参加']) {
    const button = options.getByRole('button', { name, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(button.locator('svg')).toHaveCount(1)
    await expect(options.locator('svg')).toHaveCount(1)
    await expect(detail.getByText('我：' + name, { exact: true })).toBeVisible()
  }
  await detail.getByRole('button', { name: '撤回我的回复', exact: true }).click()
  await expect(options.locator('svg')).toHaveCount(0)
  await expect(options.locator('[aria-pressed="true"]')).toHaveCount(0)
  expect(
    (
      await new AxeBuilder({ page })
        .include('dialog[open]')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze()
    ).violations,
  ).toEqual([])
})

test('编辑冲突保留原表单，读取最新后再校验提交', async ({ page }) => {
  const { editor, circle } = await openEditor(page)
  await fillValid(editor)
  await editor.getByRole('button', { name: '发起活动', exact: true }).click()
  const list = await (await page.request.get('/api/circles/' + circle.id + '/activities')).json()
  const activity = list.items[0]
  const edit = await editAgain(page)
  await write(
    page.request,
    '/circles/' + circle.id + '/activities/' + activity.id,
    {
      title: '另一处保存的名称',
      description: '',
      location: '',
      startsAt: activity.startsAt,
      endsAt: activity.endsAt,
      registrationDeadline: null,
      revision: activity.revision,
    },
    'patch',
  )
  await edit.getByRole('textbox', { name: '活动名称', exact: true }).fill('本地尚未保存')
  await edit.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(edit.getByRole('button', { name: '读取最新约定', exact: true })).toBeVisible()
  await expect(edit.getByRole('textbox', { name: '活动名称', exact: true })).toHaveValue(
    '本地尚未保存',
  )
  await edit.getByRole('button', { name: '读取最新约定', exact: true }).click()
  const confirm = page.getByRole('alertdialog', { name: '读取最新约定？', exact: true })
  await confirm.getByRole('button', { name: '读取最新', exact: true }).click()
  await expect(edit.getByRole('textbox', { name: '活动名称', exact: true })).toHaveValue(
    '另一处保存的名称',
  )
  await expect(edit.locator('.field-error')).toHaveCount(0)
  await expect(edit.locator('.error-text')).toHaveCount(0)
})
