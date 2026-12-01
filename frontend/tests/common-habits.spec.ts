import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const output = resolve('..', 'runtime', 'common-habits-20261127')
async function write(request: APIRequestContext, method: 'post' | 'put' | 'patch' | 'delete', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request[method](path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  const body = await response.text(); return body ? JSON.parse(body) : undefined
}
async function signIn(request: APIRequestContext, username = 'demo') {
  await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' })
}
async function targetCircle(request: APIRequestContext) {
  const circles = await (await request.get('/api/circles')).json()
  return circles.find((c: { name: string }) => c.name === '周末出逃计划')
}

test('圈内入口、今日签到、私密与跳过、每周问题、旅行回顾和收回', async ({ page, browser, baseURL }) => {
  await signIn(page.request)
  const circle = await targetCircle(page.request), base = '/api/circles/' + circle.id + '/habits'
  await page.goto('/circles/' + circle.id)
  await page.getByText('圈子工具', { exact: false }).first().click()
  await page.getByRole('link', { name: '共同习惯', exact: true }).click()
  await expect(page.getByRole('heading', { name: '共同习惯', exact: true })).toBeVisible()
  const editor = page.locator('.habit-editor')
  await expect(editor.getByLabel('仅自己可见', { exact: true })).toBeChecked()
  await editor.getByLabel('我的一句话', { exact: true }).fill('今天给自己的一点秘密')
  await editor.getByRole('button', { name: '收好这句话', exact: true }).click()
  await expect(editor.getByText('已收好', { exact: true })).toBeVisible()
  const peer = await browser.newContext({ baseURL })
  try {
    await signIn(peer.request, 'xiaolin')
    const periods = await (await page.request.get(base)).json()
    const daily = periods.items.find((h: { kind: string }) => h.kind === 'DAILY')
    expect((await (await peer.request.get(base + '/' + daily.id)).json()).entries).toEqual([])
    await editor.getByLabel('仅圈内可见', { exact: true }).check()
    await editor.getByLabel('我的一句话', { exact: true }).fill('今天和朋友沿河散步')
    await editor.getByRole('button', { name: '保存修改', exact: true }).click()
    await expect(page.locator('.habit-shared-entry')).toContainText('今天和朋友沿河散步')
    expect((await (await peer.request.get(base + '/' + daily.id)).json()).entries).toHaveLength(1)
    await editor.getByRole('button', { name: '今天跳过', exact: true }).click()
    await expect(editor.getByText('这次歇一歇 · 仅自己知道', { exact: true })).toBeVisible()
    const skippedProjection = await (await peer.request.get(base + '/' + daily.id)).json()
    expect(skippedProjection.entries).toEqual([]); expect(skippedProjection.myEntries).toEqual([])
    expect(JSON.stringify(skippedProjection)).not.toContain('今天给自己的一点秘密')
    await page.locator('.habit-pick').filter({ hasText: '每周一个问题' }).click()
    await editor.getByLabel('我的回答', { exact: true }).fill('这周最开心的是又见到大家')
    await editor.getByLabel('仅圈内可见', { exact: true }).check()
    await editor.getByRole('button', { name: '收好这句话', exact: true }).click()
    await expect(page.locator('.habit-shared-entry')).toContainText('这周最开心的是又见到大家')
    await page.getByRole('button', { name: '发起旅行记录', exact: true }).click()
    const travel = page.getByRole('dialog', { name: '一起留住旅途的每一天', exact: true })
    await travel.getByLabel('旅行名称', { exact: true }).fill('海边慢慢走')
    await travel.getByLabel('仅圈内可见', { exact: true }).check()
    await travel.getByRole('button', { name: '准备这段旅程', exact: true }).click()
    await expect(page.locator('.habit-prompt h2')).toHaveText('海边慢慢走')
    await editor.getByLabel('我的一句话', { exact: true }).fill('海边的晚风轻轻吹过')
    await editor.getByLabel('仅圈内可见', { exact: true }).check()
    await editor.getByRole('button', { name: '收好这句话', exact: true }).click()
    await expect(page.locator('.habit-shared-entry')).toContainText('海边的晚风轻轻吹过')
    await page.getByRole('button', { name: '结束并整理回顾', exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '结束并整理', exact: true }).click()
    await expect(page.getByRole('heading', { name: '我们的共同回顾', exact: true })).toBeVisible()
    await expect(page.locator('.habit-recap')).toContainText('海边的晚风轻轻吹过')
    const travelId = new URL(page.url()).searchParams.get('habit')!
    expect((await (await peer.request.get(base + '/' + travelId)).json()).sharedRecap).toContain('海边的晚风轻轻吹过')
    await editor.getByRole('button', { name: '收为私密', exact: true }).click()
    await expect(editor.getByRole('button', { name: '收为私密', exact: true })).toHaveCount(0)
    const withdrawn = await (await peer.request.get(base + '/' + travelId)).json()
    expect(withdrawn.sharedRecap).not.toContain('海边的晚风轻轻吹过'); expect(withdrawn.entries).toEqual([])
    await expect(page.locator('.habit-recap')).toContainText('海边的晚风轻轻吹过')
    await editor.getByRole('button', { name: '收回记录', exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '收回记录', exact: true }).click()
    await expect(page.locator('.habit-recap')).not.toContainText('海边的晚风轻轻吹过')
  } finally { await peer.close() }
})

test('私密旅行不向圈主以外的圈友暴露，未保存内容保护及失败重试', async ({ page, browser, baseURL }) => {
  await signIn(page.request)
  const circle = await targetCircle(page.request), base = '/api/circles/' + circle.id + '/habits'
  const current = await write(page.request, 'post', base + '/current')
  const weekly = current.items.find((h: { kind: string }) => h.kind === 'WEEKLY')
  await page.goto('/circles/' + circle.id + '/habits?habit=' + weekly.id)
  await page.locator('.habit-editor textarea').fill('还没保存的回答')
  await page.locator('.habit-pick').filter({ hasText: '今日一句话' }).click()
  const confirm = page.getByRole('alertdialog', { name: '离开前还有未保存的内容', exact: true })
  await confirm.getByRole('button', { name: '继续编辑', exact: true }).click()
  await expect(page.locator('.habit-editor textarea')).toHaveValue('还没保存的回答')
  await page.locator('.habit-pick').filter({ hasText: '今日一句话' }).click()
  await confirm.getByRole('button', { name: '离开页面', exact: true }).click()
  await expect(page.locator('.habit-prompt h2')).toHaveText('今日一句话')
  await page.getByRole('button', { name: '发起旅行记录', exact: true }).click()
  const form = page.getByRole('dialog', { name: '一起留住旅途的每一天', exact: true })
  await form.getByLabel('旅行名称', { exact: true }).fill('只给自己的旅行')
  await expect(form.getByLabel('仅自己可见', { exact: true })).toBeChecked()
  await form.getByRole('button', { name: '准备这段旅程', exact: true }).click()
  await expect(page.locator('.habit-prompt h2')).toHaveText('只给自己的旅行')
  const id = new URL(page.url()).searchParams.get('habit')!
  const peer = await browser.newContext({ baseURL })
  try {
    await signIn(peer.request, 'xiaolin')
    expect((await peer.request.get(base + '/' + id)).status()).toBe(404)
    expect(JSON.stringify(await (await peer.request.get(base)).json())).not.toContain('只给自己的旅行')
  } finally { await peer.close() }
  await page.route('**/api/circles/*/habits/current', r => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: '暂时无法打开共同习惯' }) }))
  await page.reload()
  await expect(page.locator('.habits-error')).toBeVisible()
  await page.unroute('**/api/circles/*/habits/current')
  await page.getByRole('button', { name: '重新加载', exact: true }).click()
  await expect(page.locator('.habit-prompt h2')).toHaveText('只给自己的旅行')
})

test('320、390、430、1440px 布局、触摸尺寸、弹窗和可访问性', async ({ page }) => {
  await signIn(page.request)
  const circle = await targetCircle(page.request)
  await page.goto('/circles/' + circle.id + '/habits')
  await expect(page.locator('.habit-editor')).toBeVisible()
  await mkdir(output, { recursive: true })
  const measurements = []
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
    const measure = await page.locator('.habits-page').evaluate(el => {
      const bounds = el.getBoundingClientRect()
      const controls = [...el.querySelectorAll<HTMLElement>('button, .habits-back, .habit-visibility label')].filter(x => x.getBoundingClientRect().height > 0)
      return { viewport: innerWidth, document: document.documentElement.scrollWidth, left: bounds.left, right: bounds.right, controls: controls.map(x => ({ text: x.innerText, height: x.getBoundingClientRect().height })) }
    })
    expect(measure.document).toBeLessThanOrEqual(width)
    expect(measure.left).toBeGreaterThanOrEqual(0); expect(measure.right).toBeLessThanOrEqual(width)
    expect(measure.controls.filter(c => c.height < 43.5)).toEqual([])
    measurements.push(measure)
    await page.screenshot({ path: resolve(output, 'layout-' + width + '.png'), fullPage: true })
    if (width === 390 || width === 1440) {
      const audit = await new AxeBuilder({ page }).include('.habits-page').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      await writeFile(resolve(output, 'accessibility-' + width + '.json'), JSON.stringify(audit, null, 2))
      expect(audit.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([])
    }
    await page.getByRole('button', { name: '发起旅行记录', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '一起留住旅途的每一天', exact: true })
    await expect(dialog).toBeVisible()
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
  }
  await writeFile(resolve(output, 'layout-measurements.json'), JSON.stringify(measurements, null, 2))
})
