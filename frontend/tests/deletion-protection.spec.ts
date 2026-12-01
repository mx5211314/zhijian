import { test, expect, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function write(
  request: APIRequestContext,
  method: 'post' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response
}
async function register(request: APIRequestContext) {
  await write(request, 'post', '/api/auth/register', {
    username: 'trash_' + randomUUID().slice(0, 8),
    password: 'TrashTest2026!',
    confirmPassword: 'TrashTest2026!',
    displayName: '删除保护验收',
  })
}
async function create(request: APIRequestContext, title: string) {
  return (
    await write(request, 'post', '/api/posts', {
      kind: 'NOTE',
      visibility: 'SELF',
      title,
      body: '删除保护的原始正文。',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    })
  ).json()
}

test('普通删除入回收站、显示永久删除时间、可恢复，永久删除需再次确认', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await register(page.request)
  const post = await create(page.request, '删除保护完整流程')
  await page.goto('/profile')
  const card = page.locator('[data-post-id="' + post.id + '"]')
  await card.locator('details.post-more-menu summary').click()
  await card.getByRole('button', { name: '删除记录', exact: true }).click()
  const softDelete = page.getByRole('alertdialog', { name: '删除这条记录？' })
  await expect(softDelete).toContainText('30 天')
  await softDelete.getByRole('button', { name: '删除记录', exact: true }).click()
  await expect(card).toHaveCount(0)
  await page.goto('/trash')
  const row = page.getByRole('listitem').filter({ hasText: post.title })
  await expect(row).toContainText('预计永久删除时间：')
  await expect(row).toContainText('还可恢复 30 天')
  await row.getByRole('button', { name: '恢复记录', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '恢复这条记录？' })
    .getByRole('button', { name: '确认恢复', exact: true })
    .click()
  await expect(row).toHaveCount(0)
  const restored = await page.request.get('/api/posts/' + post.id)
  await expect(restored).toBeOK()
  expect((await restored.json()).post.body).toBe('删除保护的原始正文。')
  await write(page.request, 'delete', '/api/posts/' + post.id)
  await page.reload()
  let purges = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/POST/' + post.id + '/purge'))
      purges++
  })
  await row.getByRole('button', { name: '永久删除', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', { name: '永久删除这条记录？' })
  await expect(confirmation).toContainText('无法恢复')
  await expect(confirmation).toContainText('共同补充、评论和修改历史')
  await confirmation.getByRole('button', { name: '取消', exact: true }).click()
  expect(purges).toBe(0)
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: '永久删除', exact: true }).click()
  const sent = page.waitForRequest((request) =>
    request.url().endsWith('/POST/' + post.id + '/purge'),
  )
  await confirmation.getByRole('button', { name: '确认永久删除', exact: true }).click()
  const payload = (await sent).postDataJSON()
  expect(payload.confirm).toBe(true)
  expect(payload.deletionId).toBeGreaterThan(0)
  await expect(row).toHaveCount(0)
  expect(purges).toBe(1)
  const trash = await (await page.request.get('/api/record-protection/trash')).json()
  expect(trash.items.some((item: { postId: number }) => item.postId === post.id)).toBe(false)
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const retry = await page.request.post(
    '/api/record-protection/trash/POST/' + post.id + '/restore',
    {
      headers: { [csrf.headerName]: csrf.token },
    },
  )
  expect(retry.status()).toBe(404)
  expect(errors).toEqual([])
})

test('手机永久删除失败保留条目可重试，共同补充删除保留所属记录', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await register(page.request)
  const post = await create(page.request, '手机删除保护验收')
  const circle = await (
    await write(page.request, 'post', '/api/circles', {
      name: '删除保护验收圈',
      description: '',
      coverKey: 'coast',
    })
  ).json()
  const memory = await (
    await write(page.request, 'post', '/api/posts', {
      kind: 'MEMORY',
      visibility: 'CIRCLE',
      circleId: circle.id,
      title: '补充删除不影响主记录',
      body: '主记录正文。',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    })
  ).json()
  const detail = await (
    await write(page.request, 'post', '/api/posts/' + memory.id + '/contributions', {
      body: '只删除这一段共同补充。',
      mediaIds: [],
    })
  ).json()
  const additionId = detail.contributions[0].id
  await write(page.request, 'delete', '/api/posts/' + memory.id + '/contributions/' + additionId)
  await write(page.request, 'delete', '/api/posts/' + post.id)
  let failing = true
  await page.route('**/api/record-protection/trash/CONTRIBUTION/*/purge', (route) =>
    failing
      ? route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ message: '仍有其他引用，请稍后重试' }),
        })
      : route.continue(),
  )
  await page.goto('/trash')
  const row = page.getByRole('listitem').filter({ hasText: memory.title })
  await row.getByRole('button', { name: '永久删除', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', { name: '永久删除这段补充？' })
  await expect(confirmation).toContainText('这段补充及其修改历史')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({
    path: '../runtime/deletion-protection-mobile-confirm.png',
    fullPage: true,
  })
  await confirmation.getByRole('button', { name: '确认永久删除', exact: true }).click()
  await expect(row.getByRole('alert')).toContainText('仍有其他引用')
  await expect(row.getByRole('button', { name: '永久删除', exact: true })).toBeEnabled()
  failing = false
  await row.getByRole('button', { name: '永久删除', exact: true }).click()
  await confirmation.getByRole('button', { name: '确认永久删除', exact: true }).click()
  await expect(row).toHaveCount(0)
  const parent = await page.request.get('/api/posts/' + memory.id)
  await expect(parent).toBeOK()
  expect((await parent.json()).contributions).toEqual([])
  await expect(page.getByRole('listitem').filter({ hasText: post.title })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
