import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

const unique = (name: string) => name + randomUUID().slice(0, 8)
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
async function write(
  request: APIRequestContext,
  method: 'post' | 'put',
  path: string,
  data: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response.json()
}
async function login(page: Page) {
  const config = await (await page.request.get('/api/auth/config')).json()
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
      { timeout: 20000, intervals: [1000, 2000] },
    )
    .toBe(200)
  await page.goto('/drafts')
  await expect(page.getByRole('heading', { name: '没写完的，也先留住。' })).toBeVisible()
}
const editor = (page: Page) => page.locator('dialog.composer-modal[open]')
const body = (form: Locator) => form.getByRole('textbox', { name: '今天有什么想留住的？' })
async function openDraft(page: Page, id: number) {
  await page.goto('/drafts')
  await page
    .locator(`[data-draft-id="${id}"]`)
    .getByRole('button', { name: '继续写', exact: true })
    .click()
  await expect(body(editor(page))).toBeEnabled()
  return editor(page)
}
async function closeSaved(form: Locator) {
  await form.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(form).not.toBeVisible()
}

test('停止输入自动保存，显示保存时间，不发布且列表最近编辑优先', async ({ page }) => {
  await login(page)
  const title = unique('自动保存')
  await page.locator('.main-column').getByRole('button', { name: '记一件小事', exact: true }).click()
  const form = editor(page)
  await expect(body(form)).toBeEnabled()
  await selectOption(form.getByLabel('留在哪里'), 'self')
  await form.getByRole('textbox', { name: '标题（可以不写）' }).fill(title)
  await body(form).fill('停止输入后留下的最后一句。')
  await expect(form.locator('[data-cloud-saved-at]')).toContainText('最后云端保存：')
  await expect(form.locator('[data-local-saved-at]')).toContainText('最后本机暂存：')
  const rows = await (await page.request.get('/api/drafts')).json()
  const saved = rows.find((row: { title: string }) => row.title === title)
  expect(saved.body).toBe('停止输入后留下的最后一句。')
  expect(
    (await (await page.request.get('/api/posts?search=' + encodeURIComponent(title))).json()).items,
  ).toHaveLength(0)
  await closeSaved(form)
  const later = await write(
    page.request,
    'post',
    '/api/drafts',
    input(unique('后创建'), '第二份草稿'),
  )
  await openDraft(page, saved.id)
  await body(form).fill('旧草稿再次编辑后应排第一。')
  await expect
    .poll(async () => (await (await page.request.get('/api/drafts/' + saved.id)).json()).body)
    .toBe('旧草稿再次编辑后应排第一。')
  await expect(form.getByText('草稿已保存', { exact: true })).toBeVisible()
  await closeSaved(form)
  const ids = await page
    .locator('[data-draft-id]')
    .evaluateAll((nodes) => nodes.map((node) => Number(node.getAttribute('data-draft-id'))))
  expect(ids.indexOf(saved.id)).toBeLessThan(ids.indexOf(later.id))
})

test('慢保存期间仍可输入，后续输入自动保存到新版本', async ({ page }) => {
  await login(page)
  const saved = await write(
    page.request,
    'post',
    '/api/drafts',
    input(unique('慢保存'), '原始正文'),
  )
  const form = await openDraft(page, saved.id)
  let release!: () => void, began!: () => void
  const started = new Promise<void>((resolve) => {
    began = resolve
  })
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let held = false
  await page.route('**/api/drafts/' + saved.id, async (route) => {
    if (route.request().method() !== 'PUT' || held) return route.continue()
    held = true
    const response = await route.fetch()
    began()
    await gate
    await route.fulfill({ response })
  })
  await body(form).fill('提交到服务器的第一版')
  await started
  await expect(body(form)).toBeEnabled()
  await body(form).fill('等待响应时继续写下的第二版')
  release()
  await expect
    .poll(async () => (await (await page.request.get('/api/drafts/' + saved.id)).json()).body)
    .toBe('等待响应时继续写下的第二版')
  await expect(body(form)).toHaveValue('等待响应时继续写下的第二版')
})

test('断网保留最后输入，关闭重开恢复且显示本机暂存时间', async ({ page, context }) => {
  await login(page)
  const saved = await write(
    page.request,
    'post',
    '/api/drafts',
    input(unique('离线副本'), '云端原文'),
  )
  const form = await openDraft(page, saved.id)
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    await new Promise<void>((resolve, reject) => {
      const channel = new MessageChannel()
      const timer = setTimeout(() => { channel.port1.close(); reject(new Error('离线资源准备超时')) }, 15000)
      channel.port1.onmessage = event => {
        clearTimeout(timer)
        channel.port1.close()
        if (event.data?.type === 'OFFLINE_READY') resolve()
        else reject(new Error('离线资源准备失败'))
      }
      registration.active!.postMessage({ type: 'PREPARE_OFFLINE' }, [channel.port2])
    })
  })
  await context.setOffline(true)
  await body(form).fill('断网时留下的最后一句')
  await expect(form.locator('[data-local-saved-at]')).toBeVisible()
  await page.reload()
  await expect(page).toHaveURL(/[/]offline$/)
  await expect(page.locator('[data-local-draft-id]')).toHaveCount(1)
  await page.locator('[data-local-draft-id]').getByRole('button', { name: '恢复并继续写' }).click()
  await expect(body(editor(page))).toHaveValue('断网时留下的最后一句')
  await context.setOffline(false)
  await expect(editor(page).getByText('网络已恢复，有本机内容待同步')).toBeVisible()
  expect((await (await page.request.get('/api/drafts/' + saved.id)).json()).body).toBe('云端原文')
})

test('另一标签页保存立即提示冲突，本页内容保留且可选择版本', async ({ page, context }) => {
  await login(page)
  const saved = await write(
    page.request,
    'post',
    '/api/drafts',
    input(unique('标签冲突'), '共同起点'),
  )
  const other = await context.newPage()
  const form = await openDraft(page, saved.id)
  const otherForm = await openDraft(other, saved.id)
  await body(form).fill('第一标签页已保存的正文')
  await expect
    .poll(async () => (await (await page.request.get('/api/drafts/' + saved.id)).json()).revision)
    .toBe(1)
  await expect(otherForm.getByLabel('选择保留版本')).toBeVisible()
  await expect(body(otherForm)).toHaveValue('共同起点')
  await body(otherForm).fill('第二标签页需要保留的正文')
  await otherForm.getByRole('button', { name: '保留本机版本', exact: true }).click()
  expect((await (await page.request.get('/api/drafts/' + saved.id)).json()).body).toBe(
    '第一标签页已保存的正文',
  )
  await otherForm.getByRole('button', { name: '同步草稿', exact: true }).click()
  await expect
    .poll(async () => (await (await page.request.get('/api/drafts/' + saved.id)).json()).body)
    .toBe('第二标签页需要保留的正文')
  await expect(form.getByLabel('选择保留版本')).toBeVisible()
  await form.getByRole('button', { name: '保留云端版本', exact: true }).click()
  await expect(body(form)).toHaveValue('第二标签页需要保留的正文')
})
