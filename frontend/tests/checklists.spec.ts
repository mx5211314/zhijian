import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Checklist, ChecklistItem } from '../src/lib/checklists'
const baseURL = 'http://127.0.0.1:5189'
async function write(
  request: APIRequestContext,
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function login(request: APIRequestContext, username = 'demo') {
  await expect(
    await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' }),
  ).toBeOK()
}
async function fixture(request: APIRequestContext) {
  const circles = await (await request.get('/api/circles')).json()
  const circleId = circles.find((circle: { name: string }) => circle.name === '周末出逃计划')
    .id as number
  return { circleId, path: '/api/circles/' + circleId + '/checklists' }
}
async function createList(request: APIRequestContext, path: string, title: string) {
  const result = await write(request, 'post', path, {
    title,
    description: '把约定留下',
    category: 'WISH',
    requestKey: randomUUID(),
  })
  await expect(result).toBeOK()
  return (await result.json()) as Checklist
}
test.beforeEach(async ({ page, baseURL: actual }) => {
  expect(actual).toBe(baseURL)
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await login(page.request)
})
test('心愿清单、认领完成、附照留念与回忆链接完整流程', async ({ page }) => {
  const { circleId, path } = await fixture(page.request),
    title = '一起追日出 ' + randomUUID().slice(0, 8)
  await page.goto('/circles/' + circleId + '?tab=checklists')
  await page.getByRole('button', { name: '新建清单', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '新建共同清单' })
  await editor.getByLabel('清单名称').fill(title)
  await editor.getByLabel('清单说明').fill('今年答应过彼此的事，一起去完成。')
  await editor.getByRole('button', { name: '创建清单', exact: true }).click()
  await expect(editor).not.toBeVisible()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await page.getByRole('button', { name: '添加第一项', exact: true }).click()
  const itemEditor = page.getByRole('dialog', { name: '添加清单事项' })
  await itemEditor.getByLabel('事项名称').fill('海边看一次日出')
  await itemEditor.getByLabel('事项备注').fill('记得带相机和热茶')
  await itemEditor.getByRole('button', { name: '添加事项', exact: true }).click()
  await expect(itemEditor).not.toBeVisible()
  const row = page.locator('[data-checklist-item]').filter({ hasText: '海边看一次日出' })
  await row.getByRole('button', { name: '我来认领', exact: true }).click()
  await expect(row).toContainText('我来负责')
  await row.getByRole('button', { name: '标记完成', exact: true }).click()
  await expect(row.getByText('已完成', { exact: true })).toBeVisible()
  await row.getByRole('button', { name: '恢复待办', exact: true }).click()
  await expect(row.getByText('待办', { exact: true })).toBeVisible()
  await row.getByRole('button', { name: '标记完成', exact: true }).click()
  await row.getByRole('button', { name: '为已完成事项写下共同回忆', exact: true }).click()
  const memory = page.getByRole('dialog', { name: '把完成的事，留下来' })
  await memory.getByLabel('完成后的感想').fill('我们真的起了个大早，等到了海平面上的第一束光。')
  await memory.getByLabel('地点（选填）').fill('海边')
  await memory.getByLabel('添加留念照片', { exact: true }).setInputFiles({
    name: 'sunrise.jpg',
    mimeType: 'image/jpeg',
    buffer: await readFile('public/images/coast.jpg'),
  })
  await expect(memory.locator('.photo-organizer')).toBeVisible()
  await memory.getByRole('checkbox').check()
  await memory.getByRole('button', { name: '发布共同回忆', exact: true }).click()
  await expect(memory).not.toBeVisible()
  await expect(row.getByText('已完成', { exact: true })).toBeVisible()
  await expect(page.getByText('已为这件完成的事写下共同回忆；事项仍保留在清单中')).toBeVisible()
  await expect(row.getByRole('button', { name: '查看共同回忆 →' })).toBeVisible()
  const result = await (await page.request.get(path)).json()
  const list = result.items.find((item: Checklist) => item.title === title) as Checklist
  const detail = await (await page.request.get(path + '/' + list.id)).json()
  expect(detail.list.completedCount).toBe(1)
  const postId = detail.items[0].memoryPostId
  expect(postId).toBeTruthy()
  await row.getByRole('button', { name: '查看共同回忆 →' }).click()
  const story = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await expect(story).toContainText('我们真的起了个大早')
  await expect(story.locator('img').first()).toBeVisible()
  expect((await (await page.request.get('/api/posts/' + postId)).json()).post.images).toHaveLength(
    1,
  )
})
test('准备清单编辑、截止日期、释放认领和移除确认', async ({ page }) => {
  const { circleId } = await fixture(page.request),
    title = '露营装备 ' + randomUUID().slice(0, 8)
  await page.goto('/circles/' + circleId + '?tab=checklists')
  await page.getByRole('button', { name: '新建清单', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '新建共同清单' })
  await selectOption(editor.getByLabel('清单类型'), 'PREPARATION')
  await editor.getByLabel('清单名称').fill(title)
  await editor.getByRole('button', { name: '创建清单', exact: true }).click()
  await expect(editor).not.toBeVisible()
  await page.getByRole('button', { name: '添加第一项', exact: true }).click()
  const itemEditor = page.getByRole('dialog', { name: '添加清单事项' })
  await itemEditor.getByLabel('事项名称').fill('带帐篷')
  await itemEditor.getByRole('button', { name: '设置截止日期（选填）', exact: true }).click()
  await itemEditor.getByRole('button', { name: /^截止日期（选填）/ }).click()
  await selectOption(itemEditor.getByLabel('选择年份'), '2100')
  await selectOption(itemEditor.getByLabel('选择月份'), '11')
  await itemEditor.locator('[data-date="2100-12-31"]').click()
  await itemEditor.getByRole('button', { name: '添加事项', exact: true }).click()
  await expect(itemEditor).not.toBeVisible()
  const row = page.locator('[data-checklist-item]')
  await expect(row).toContainText('2100')
  await row.getByRole('button', { name: '我来认领', exact: true }).click()
  await row.getByRole('button', { name: '释放认领', exact: true }).click()
  await expect(row).toContainText('还没人认领')
  await row.getByRole('button', { name: '编辑事项：带帐篷', exact: true }).click()
  const edit = page.getByRole('dialog', { name: '编辑清单事项' })
  await edit.getByLabel('事项名称').fill('带两顶帐篷')
  await edit.getByRole('button', { name: '清除截止日期' }).click()
  await edit.getByRole('button', { name: '保存修改' }).click()
  await expect(edit).not.toBeVisible()
  await expect(row).toContainText('带两顶帐篷')
  await expect(row).not.toContainText('2100')
  await row.getByRole('button', { name: '移除事项：带两顶帐篷' }).click()
  await page.getByRole('button', { name: '确认移除', exact: true }).click()
  await expect(page.locator('[data-checklist-item]')).toHaveCount(0)
})
test('两个账号争抢认领时旧版本返回冲突，朋友可完成后写回忆', async ({ page, browser }) => {
  const { path } = await fixture(page.request),
    list = await createList(page.request, path, '认领竞争 ' + randomUUID().slice(0, 8))
  const added = await write(page.request, 'post', path + '/' + list.id + '/items', {
    title: '采购饮用水',
    note: '',
    requestKey: randomUUID(),
  })
  await expect(added).toBeOK()
  const item = (await added.json()) as ChecklistItem
  const friend = await browser.newContext({ baseURL })
  await login(friend.request, 'xiaolin')
  try {
    const target = path + '/' + list.id + '/items/' + item.id
    const claim = await write(friend.request, 'put', target + '/claim', {
      claimed: true,
      revision: item.revision,
    })
    await expect(claim).toBeOK()
    const conflict = await write(page.request, 'put', target + '/claim', {
      claimed: true,
      revision: item.revision,
    })
    expect(conflict.status()).toBe(409)
    const claimed = (await claim.json()) as ChecklistItem
    const complete = await write(friend.request, 'put', target + '/completion', {
      completed: true,
      revision: claimed.revision,
    })
    await expect(complete).toBeOK()
    const completed = (await complete.json()) as ChecklistItem
    const mem = await write(friend.request, 'post', target + '/memory', {
      revision: completed.revision,
      title: '采购完成',
      body: '准备齐全了',
      occurredOn: '2026-11-26',
      location: '',
      mediaIds: [],
      mediaCaptions: {},
    })
    await expect(mem).toBeOK()
    const retry = await write(friend.request, 'post', target + '/memory', {
      revision: completed.revision,
      title: '采购完成',
      body: '准备齐全了',
      occurredOn: '2026-11-26',
      location: '',
      mediaIds: [],
      mediaCaptions: {},
    })
    await expect(retry).toBeOK()
    expect((await retry.json()).postId).toBe((await mem.json()).postId)
  } finally {
    await friend.close()
  }
})
test('手机320和390宽度不溢出，清单操作符合基本无障碍', async ({ page }) => {
  const { circleId, path } = await fixture(page.request)
  const list = await createList(page.request, path, '手机清单 ' + randomUUID().slice(0, 8))
  await write(page.request, 'post', path + '/' + list.id + '/items', {
    title: '一起走很长很长的路，也记得带好每一份重要的小东西',
    note: '超长备注与成员负责信息都可以自然换行。',
    requestKey: randomUUID(),
  })
  await page.goto('/circles/' + circleId + '?tab=checklists')
  await page.locator('.checklist-card').filter({ hasText: list.title }).click()
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(page.locator('[data-checklist-item]')).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    const box = await page.getByRole('button', { name: '标记完成', exact: true }).boundingBox()
    expect(box!.height).toBeGreaterThanOrEqual(44)
  }
  const accessibility = await new AxeBuilder({ page })
    .include('.circle-checklists')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze()
  expect(accessibility.violations).toEqual([])
  await page.screenshot({
    path: '../runtime/checklists-validation-20261126/mobile-final.png',
    fullPage: true,
  })
})
