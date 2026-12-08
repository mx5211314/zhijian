import { selectOption } from './helpers/select-option'
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import type { CirclePoll, Draft, Post, PostDetail, Notification } from '../src/types'

let baseURL = ''
async function write(request: APIRequestContext, method: 'post' | 'put' | 'patch' | 'delete', path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function login(request: APIRequestContext, username: string) {
  await expect(await write(request, 'post', '/api/auth/login', { username, password: 'Between2026!' })).toBeOK()
}
async function friend(browser: Browser) {
  const context = await browser.newContext({ baseURL })
  await login(context.request, 'xiaolin')
  return context
}
async function fixture(request: APIRequestContext) {
  const groups = await (await request.get('/api/circles')).json()
  const circle = groups.find((group: { name: string }) => group.name === '周末出逃计划')
  expect(circle).toBeTruthy()
  const rows = await (await request.get('/api/circles/' + circle.id + '/members')).json()
  return { circleId: circle.id as number, friendId: rows.find((m: { user: { username: string } }) => m.user.username === 'xiaolin').user.id as number }
}
async function post(request: APIRequestContext, circleId: number, title: string, mentionUserIds: number[] = []) {
  const result = await write(request, 'post', '/api/posts', {
    kind: 'MEMORY', visibility: 'CIRCLE', circleId, title, body: '一次真实的圈内互动记录。',
    timeLabel: '', location: '', linkUrl: '', mediaIds: [], mentionUserIds,
  })
  await expect(result).toBeOK()
  return await result.json() as Post
}
function pollInput(question: string, options = ['山里', '海边', '公园']) {
  return { question, options, multiple: true, closesAt: new Date(Date.now() + 86400000).toISOString(), allowChange: true, resultsVisibility: 'AFTER_VOTE', requestKey: randomUUID() }
}
async function openMemory(page: Page, circleId: number, title: string) {
  await page.goto('/circles/' + circleId)
  await page.locator('[data-post-id]').getByRole('button', { name: title, exact: true }).click()
  return page.getByRole('dialog', { name: '把回忆，一起写完整' })
}
test.beforeEach(async ({ page, baseURL: current }) => {
  expect(current).toBeTruthy()
  baseURL = current!
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await login(page.request, 'demo')
})

test('发布和编辑提及保留草稿选择，朋友通过通知定位记录', async ({ page, browser }) => {
  const { circleId, friendId } = await fixture(page.request)
  const title = '提及发布 ' + randomUUID().slice(0, 8), context = await friend(browser)
  try {
    await page.goto('/circles/' + circleId)
    await page.locator('.circle-home-heading').getByRole('button', { name: '记一件小事', exact: true }).click()
    const editor = page.locator('.composer-modal')
    await editor.getByRole('button', { name: '共同记录', exact: true }).click()
    await editor.getByLabel('给这件事起个名字').fill(title)
    await editor.getByLabel('从你的视角开始，朋友可以接着补充').fill('这次想和小林一起记住。')
    await editor.getByRole('button', { name: '@圈友', exact: true }).click()
    await editor.getByLabel('搜索圈友').fill('xiaolin')
    await editor.getByRole('checkbox', { name: /小林/ }).check()
    await editor.getByRole('button', { name: '选好了', exact: true }).click()
    await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
    await expect(editor).not.toBeVisible()
    const savedDrafts = await (await page.request.get('/api/drafts')).json() as Draft[]
    const draft = savedDrafts.find(item => item.title === title)!
    expect(draft.mentions?.map(person => person.id)).toEqual([friendId])
    const beforePublication = await (await context.request.get('/api/notifications')).json() as Notification[]
    expect(beforePublication.filter(item => item.postTitle === title)).toHaveLength(0)
    await page.goto('/drafts')
    await page.locator('[data-draft-id="' + draft.id + '"]').getByRole('button', { name: '继续写', exact: true }).click()
    const restored = page.getByRole('dialog', { name: '继续写草稿', exact: true })
    await restored.getByRole('button', { name: /@圈友/ }).click()
    await expect(restored.getByRole('checkbox', { name: /小林/ })).toBeChecked()
    await restored.getByRole('button', { name: '选好了', exact: true }).click()
    await restored.getByRole('button', { name: '发布', exact: true }).click()
    const review = restored.getByRole('region', { name: '发布前检查', exact: true })
    for (const checkbox of await review.getByRole('checkbox').all()) await checkbox.check()
    await restored.getByRole('button', { name: '确认发布', exact: true }).click()
    await expect(restored).not.toBeVisible()
    await page.goto('/circles/' + circleId)
    const created = (await (await page.request.get('/api/posts?circleId=' + circleId)).json()).items.find((p: Post) => p.title === title) as Post
    expect(created.mentions?.map(m => m.id)).toEqual([friendId])
    const card = page.locator('[data-post-id="' + created.id + '"]')
    await expect(card.locator('.mention-tags')).toContainText('@小林')
    await card.locator('.post-more-menu > summary').click()
    await card.getByRole('button', { name: '编辑记录', exact: true }).click()
    const edit = page.getByRole('dialog', { name: '编辑共同回忆', exact: true })
    await edit.getByLabel('从你的视角开始，朋友可以接着补充').fill('修改正文也保留小林。')
    await edit.getByRole('button', { name: '保存修改', exact: true }).click()
    const editReview = edit.getByRole('region', { name: '发布前检查', exact: true })
    await expect(editReview).toHaveAttribute('aria-busy', 'false')
    for (const checkbox of await editReview.getByRole('checkbox').all()) await checkbox.check()
    await edit.getByRole('button', { name: '保存修改', exact: true }).click()
    await expect(edit).not.toBeVisible()
    const notes = await (await context.request.get('/api/notifications')).json() as Notification[]
    expect(notes.filter(n => n.postId === created.id)).toHaveLength(1)
    const otherPage = await context.newPage()
    await otherPage.goto('/notifications?tab=responses')
    await otherPage.locator('.notification-item').filter({ hasText: title }).click()
    const detail = otherPage.getByRole('dialog', { name: '把回忆，一起写完整' })
    await expect(detail.locator('#story-post')).toHaveClass(/interaction-highlight/)
    await expect(detail).toContainText('修改正文也保留小林。')
  } finally { await context.close() }
})

test('回复讨论折叠与展开，回复和补充通知准确定位，删除根评论保留讨论', async ({ page, browser }) => {
  const { circleId, friendId } = await fixture(page.request)
  const title = '回复讨论 ' + randomUUID().slice(0, 8), p = await post(page.request, circleId, title), context = await friend(browser)
  try {
    const rootResponse = await write(context.request, 'post', '/api/posts/' + p.id + '/comments', { body: '小林的根评论' })
    await expect(rootResponse).toBeOK()
    const root = (await rootResponse.json() as PostDetail).comments[0]!
    const detail = await openMemory(page, circleId, title)
    await detail.getByRole('button', { name: '回复小林的评论', exact: true }).click()
    await detail.getByLabel('你的评论', { exact: true }).fill('接上你的那句话')
    await detail.locator('.mention-picker').getByRole('button', { name: '@圈友', exact: true }).click()
    await detail.getByLabel('搜索圈友').fill('xiaolin')
    await detail.getByRole('checkbox', { name: /小林/ }).check()
    await detail.getByRole('button', { name: '选好了', exact: true }).click()
    await detail.getByRole('button', { name: '发送留言', exact: true }).click()
    await expect(detail.locator('.thread-reply')).toContainText('接上你的那句话')
    await detail.getByRole('button', { name: '收起讨论', exact: true }).click()
    await expect(detail.locator('.thread-reply')).toHaveCount(0)
    await detail.getByRole('button', { name: '查看讨论（1 条回复）', exact: true }).click()
    await expect(detail.locator('.thread-reply')).toContainText('接上你的那句话')
    const notes = await (await context.request.get('/api/notifications')).json() as Notification[]
    const replyNotes = notes.filter(n => n.postId === p.id)
    expect(replyNotes).toHaveLength(1)
    expect(replyNotes[0]!.kind).toBe('REPLY')
    const otherPage = await context.newPage()
    await otherPage.goto('/notifications?tab=responses')
    await otherPage.locator('.notification-item').filter({ hasText: '接上你的那句话' }).click()
    const otherDetail = otherPage.getByRole('dialog', { name: '把回忆，一起写完整' })
    await expect(otherDetail.locator('#story-comment-' + replyNotes[0]!.activityId)).toHaveClass(/interaction-highlight/)
    await otherDetail.getByRole('button', { name: '关闭', exact: true }).click()
    await expect(await write(page.request, 'post', '/api/posts/' + p.id + '/contributions', { body: '给小林补上的共同回忆', mediaIds: [], mentionUserIds: [friendId] })).toBeOK()
    await otherPage.reload()
    await otherPage.locator('.notification-item').filter({ hasText: '给小林补上的共同回忆' }).click()
    await expect(otherPage.locator('.contribution-item[id^="story-contribution-"]')).toHaveClass(/interaction-highlight/)
    await otherDetail.getByRole('button', { name: '关闭', exact: true }).click()
    await expect(await write(context.request, 'delete', '/api/posts/' + p.id + '/comments/' + root.id)).toBeOK()
    await detail.getByRole('button', { name: '关闭', exact: true }).click()
    const reopened = await openMemory(page, circleId, title)
    await expect(reopened).toContainText('原评论已删除或不可见')
    const discussion = reopened.getByRole('button', { name: /^(查看讨论（1 条回复）|收起讨论)$/ })
    if (await discussion.getAttribute('aria-expanded') === 'false') await discussion.click()
    await expect(reopened.locator('.thread-reply')).toContainText('接上你的那句话')
  } finally { await context.close() }
})

test('投票创建、结果保密、多选改票、版本冲突刷新与禁止改票', async ({ page, browser }) => {
  const { circleId } = await fixture(page.request)
  const title = '投票验证 ' + randomUUID().slice(0, 8), context = await friend(browser)
  try {
    await page.goto('/circles/' + circleId)
    await page.locator('.circle-tools-menu > summary').click()
    await page.getByRole('button', { name: '圈内投票', exact: true }).click()
    await page.getByRole('button', { name: '发起投票', exact: true }).click()
    const editor = page.getByRole('dialog', { name: '发起圈内投票' })
    await editor.getByLabel('投票题目', { exact: true }).fill(title)
    await editor.getByLabel('选项 1', { exact: true }).fill('山里')
    await editor.getByLabel('选项 2', { exact: true }).fill('海边')
    await selectOption(editor.getByRole('combobox', { name: '选择方式', exact: true }), { label: '多选' })
    await editor.getByRole('button', { name: '发起投票', exact: true }).click()
    await expect(editor).not.toBeVisible()
    const card = page.locator('[data-poll-id]').filter({ hasText: title })
    await expect(card).toContainText('投票后查看结果')
    expect(await card.locator('.poll-count').count()).toBe(0)
    const rows = await (await page.request.get('/api/circles/' + circleId + '/polls')).json()
    const saved = rows.items.find((p: CirclePoll) => p.question === title) as CirclePoll
    expect(saved.resultsVisible).toBe(false)
    expect(saved.participantCount).toBeUndefined()
    expect(saved.options.every(o => o.voteCount == null)).toBe(true)
    await card.getByRole('checkbox', { name: '山里', exact: true }).check()
    await card.getByRole('checkbox', { name: '海边', exact: true }).check()
    await card.getByRole('button', { name: '提交投票', exact: true }).click()
    await expect(card).toContainText('1 人参与')
    await expect(card.locator('.poll-count')).toHaveText(['1 票 · 100%', '1 票 · 100%'])
    await expect(await write(page.request, 'put', '/api/circles/' + circleId + '/polls/' + saved.id + '/vote', { optionIds: [saved.options[1]!.id], revision: 1 })).toBeOK()
    await card.getByRole('checkbox', { name: /海边/ }).uncheck()
    await card.getByRole('button', { name: '修改选择', exact: true }).click()
    await expect(card.getByRole('alert')).toContainText('其他页面更新')
    await card.getByRole('button', { name: '刷新投票', exact: true }).click()
    // 刷新后以服务器票数为基线，但保留冲突前尚未提交的“山里”改票草稿。
    await expect(card.getByRole('checkbox', { name: /山里/ })).toBeChecked()
    await expect(card.getByRole('checkbox', { name: /海边/ })).not.toBeChecked()
    await expect(card).toContainText('修改尚未提交')
    const fixedResponse = await write(context.request, 'post', '/api/circles/' + circleId + '/polls', { ...pollInput('固定单选 ' + title), multiple: false, allowChange: false, resultsVisibility: 'AFTER_CLOSE' })
    await expect(fixedResponse).toBeOK()
    const fixed = await fixedResponse.json() as CirclePoll
    await page.reload()
    await page.locator('.circle-tools-menu > summary').click()
    await page.getByRole('button', { name: '圈内投票', exact: true }).click()
    const fixedCard = page.locator('[data-poll-id="' + fixed.id + '"]')
    await fixedCard.getByRole('radio', { name: '山里', exact: true }).check()
    await fixedCard.getByRole('button', { name: '提交投票', exact: true }).click()
    await expect(fixedCard.locator('input').first()).toBeDisabled()
    await expect(fixedCard).toContainText('截止后公布结果')
    await expect(fixedCard.getByRole('button', { name: '修改选择', exact: true })).toHaveCount(0)
  } finally { await context.close() }
})

test('管理员置顶排序与取消，普通成员没有管理按钮', async ({ page, browser }) => {
  const { circleId } = await fixture(page.request), suffix = randomUUID().slice(0, 8)
  const first = await post(page.request, circleId, '置顶一 ' + suffix), second = await post(page.request, circleId, '置顶二 ' + suffix), context = await friend(browser)
  try {
    const existing = await (await page.request.get('/api/circles/' + circleId + '/pins')).json() as Post[]
    for (const row of existing) await expect(await write(page.request, 'put', '/api/posts/' + row.id + '/pin', { active: false })).toBeOK()
    await page.goto('/circles/' + circleId)
    await page.locator('[data-post-id="' + first.id + '"] .post-more-menu > summary').click()
    await page.locator('[data-post-id="' + first.id + '"]').getByRole('button', { name: '置顶记录', exact: true }).click()
    await expect(page.getByRole('region', { name: '重要记录置顶' })).toContainText(first.title)
    await page.locator('[data-post-id="' + second.id + '"] .post-more-menu > summary').click()
    await page.locator('[data-post-id="' + second.id + '"]').getByRole('button', { name: '置顶记录', exact: true }).click()
    const pins = page.getByRole('region', { name: '重要记录置顶' })
    await expect(pins.locator('li')).toHaveCount(2)
    await pins.getByRole('button', { name: '上移置顶：' + second.title, exact: true }).click()
    await expect(pins.locator('li').first()).toContainText(second.title)
    await page.reload()
    await expect(pins.locator('li').first()).toContainText(second.title)
    const otherPage = await context.newPage()
    await otherPage.goto('/circles/' + circleId)
    await expect(otherPage.getByRole('region', { name: '重要记录置顶' })).toContainText(second.title)
    await expect(otherPage.getByRole('button', { name: /^上移置顶：/ })).toHaveCount(0)
    await expect(otherPage.getByRole('button', { name: '置顶记录', exact: true })).toHaveCount(0)
    expect((await write(context.request, 'put', '/api/posts/' + first.id + '/pin', { active: false })).status()).toBe(403)
    const pinMenu = page.locator('[data-post-id="' + first.id + '"] .post-more-menu')
    if ((await pinMenu.getAttribute('open')) === null) await pinMenu.locator('summary').click()
    await page.locator('[data-post-id="' + first.id + '"]').getByRole('button', { name: '取消置顶', exact: true }).click()
    await expect(pins.locator('li')).toHaveCount(1)
    await expect(pins.locator('li')).toContainText(second.title)
  } finally { await context.close() }
})

test('手机投票和创建布局无横向溢出，通过主要无障碍检查', async ({ page }, testInfo) => {
  const { circleId } = await fixture(page.request), question = '手机上一起决定 ' + randomUUID().slice(0, 8)
  await page.setViewportSize({ width: 390, height: 844 })
  const response = await write(page.request, 'post', '/api/circles/' + circleId + '/polls', pollInput(question, ['去海边散步，带上相机一起拍照', '找一家安静的小店，聊聊最近的小事']))
  await expect(response).toBeOK()
  const saved = await response.json() as CirclePoll
  await page.goto('/circles/' + circleId + '?tab=polls')
  const card = page.locator('[data-poll-id="' + saved.id + '"]')
  await expect(card).toBeVisible()
  await card.getByRole('checkbox').first().check()
  await card.getByRole('button', { name: '提交投票', exact: true }).click()
  await expect(card).toContainText('1 人参与')
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await card.getByRole('button', { name: '刷新投票', exact: true }).click()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await card.screenshot({ path: testInfo.outputPath('poll-mobile.png') })
  const accessibility = await new AxeBuilder({ page }).include('.circle-polls').withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(accessibility.violations).toEqual([])
  await page.getByRole('button', { name: '发起投票', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '发起圈内投票' })
  expect(await editor.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  const editorA11y = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(editorA11y.violations).toEqual([])
})

test('手机回复可提及圈友，讨论折叠与窄屏布局可用', async ({ page, browser }) => {
  const { circleId } = await fixture(page.request), context = await friend(browser)
  const title = '手机回复 ' + randomUUID().slice(0, 8), p = await post(page.request, circleId, title)
  try {
    await expect(await write(context.request, 'post', '/api/posts/' + p.id + '/comments', { body: '手机上也能接上这句话' })).toBeOK()
    await page.setViewportSize({ width: 320, height: 844 })
    const detail = await openMemory(page, circleId, title)
    await detail.getByRole('button', { name: '回复小林的评论', exact: true }).click()
    await detail.getByLabel('你的评论', { exact: true }).fill('用手机回复并提醒小林。')
    await detail.getByRole('button', { name: '@圈友', exact: true }).click()
    await detail.getByLabel('搜索圈友').fill('xiaolin')
    await detail.getByRole('checkbox', { name: /小林/ }).check()
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 })
      expect(await detail.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    await detail.getByRole('button', { name: '选好了', exact: true }).click()
    await detail.getByRole('button', { name: '发送留言', exact: true }).click()
    await expect(detail.locator('.thread-reply')).toContainText('用手机回复并提醒小林。')
    await expect(detail.locator('.thread-reply .mention-tags')).toContainText('@小林')
    await detail.getByRole('button', { name: '收起讨论', exact: true }).click()
    await expect(detail.locator('.thread-reply')).toHaveCount(0)
    await detail.getByRole('button', { name: '查看讨论（1 条回复）', exact: true }).click()
    const accessibility = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(accessibility.violations).toEqual([])
    const notes = await (await context.request.get('/api/notifications')).json() as Notification[]
    expect(notes.filter(item => item.postId === p.id)).toHaveLength(1)
    expect(notes.find(item => item.postId === p.id)!.kind).toBe('REPLY')
  } finally { await context.close() }
})
