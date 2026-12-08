import { clickCircleManagement } from './helpers/circle-navigation'
import { approvePending } from './helpers/join-approval'
import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { confirmPhotoReview } from './helpers/photo-review'

test('首页、完整发布、共同补充、收藏、搜索与刷新持久化', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '把我们的小事， 慢慢记下来。' })).toBeVisible()
  await expect(page.locator('[data-post-id]')).toHaveCount(5)
  await page.locator('.quick-composer').getByRole('button', { name: '记一件小事' }).click()
  const dialog = page.locator('.composer-modal')
  await dialog.getByRole('button', { name: '共同记录', exact: true }).click()
  await dialog.getByLabel('给这件事起个名字').fill('自动测试 · 一起去看海')
  await dialog
    .getByLabel('从你的视角开始，朋友可以接着补充')
    .fill('确认内容保存在服务端，而不是浏览器的临时状态。')
  await dialog.getByLabel('从相册选择照片', { exact: true }).setInputFiles(resolve('public/images/coast.jpg'))
  await expect(dialog.getByAltText('待发布照片')).toBeVisible()
  await confirmPhotoReview(dialog)
  await dialog.getByRole('button', { name: '发布' }).click()
  await expect(dialog).not.toBeVisible()
  await expect(
    page.getByRole('button', { name: '自动测试 · 一起去看海', exact: true }),
  ).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '自动测试 · 一起去看海', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await detail.getByLabel('你的补充').fill('我还记得那天的风。')
  await detail.getByRole('button', { name: '补上这一笔' }).click()
  await expect(detail.getByText('我还记得那天的风。', { exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '只是聊聊' }).click()
  await detail.getByLabel('你的评论').fill('下一次再出发！')
  await detail.getByRole('button', { name: '发送留言' }).click()
  await expect(detail.getByText('下一次再出发！', { exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  const card = page.locator('[data-post-id]').filter({ hasText: '自动测试 · 一起去看海' })
  await card.getByRole('button', { name: /^喜欢这条记录/ }).click()
  await expect(card.getByRole('button', { name: /^取消喜欢/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await card.getByRole('button', { name: '收藏记录', exact: true }).click()
  await page.locator('.sidebar').getByRole('link', { name: '我的收藏', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '自动测试 · 一起去看海', exact: true }),
  ).toBeVisible()
  await page.getByLabel('搜索有权限查看的记录').fill('一起去看海')
  await page.getByLabel('搜索有权限查看的记录').press('Enter')
  await expect(page.locator('[data-post-id]')).toHaveCount(1)
  await expect(page.locator('[data-post-id]')).toContainText('自动测试 · 一起去看海')
  expect(errors).toEqual([])
})

test('作者可以分别编辑记录、自己的评论和自己的共同补充', async ({ page }) => {
  await page.goto('/')
  await page.locator('.quick-composer').getByRole('button', { name: '记一件小事' }).click()
  let composer = page.locator('.composer-modal')
  await composer.getByRole('button', { name: '共同记录', exact: true }).click()
  await composer.getByLabel('给这件事起个名字').fill('可逐项编辑的共同回忆')
  await composer.getByLabel('从你的视角开始，朋友可以接着补充').fill('记录的初始正文。')
  await composer.getByRole('button', { name: '发布', exact: true }).click()
  await expect(composer).not.toBeVisible()

  await page.getByRole('button', { name: '可逐项编辑的共同回忆', exact: true }).click()
  let detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await detail.getByLabel('你的补充').fill('共同补充的初始文字。')
  await detail.getByRole('button', { name: '补上这一笔' }).click()
  await expect(detail.getByText('共同补充的初始文字。', { exact: true })).toBeVisible()
  await detail.locator('.contribution-item summary').click()
  await detail.getByRole('button', { name: '编辑补充' }).click()
  await detail.getByLabel('补充正文').fill('只修改我自己的补充。')
  await detail.getByRole('button', { name: '保存补充' }).click()
  await expect(detail.getByText('只修改我自己的补充。', { exact: true })).toBeVisible()

  await detail.getByRole('button', { name: '只是聊聊' }).click()
  await detail.getByLabel('你的评论').fill('评论的初始文字。')
  await detail.getByRole('button', { name: '发送留言' }).click()
  await expect(detail.getByText('评论的初始文字。', { exact: true })).toBeVisible()
  await detail.locator('.reply-item summary').click()
  await detail.getByRole('button', { name: '编辑评论' }).click()
  await detail.getByLabel('评论正文').fill('只修改我自己的评论。')
  await detail.getByRole('button', { name: '保存评论' }).click()
  await expect(detail.getByText('只修改我自己的评论。', { exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '关闭', exact: true }).click()

  const card = page.locator('[data-post-id]').filter({ hasText: '可逐项编辑的共同回忆' })
  await card.locator('.post-more-menu > summary').click()
  await card.getByRole('button', { name: '编辑记录', exact: true }).click()
  composer = page.getByRole('dialog', { name: /编辑这件小事|编辑共同回忆/ })
  await composer.getByLabel('从你的视角开始，朋友可以接着补充').fill('主记录也已更新。')
  await composer.getByRole('button', { name: '保存修改' }).click()
  await expect(composer).not.toBeVisible()
  await card.getByRole('button', { name: '可逐项编辑的共同回忆', exact: true }).click()
  detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await expect(detail.getByText('主记录也已更新。', { exact: true })).toBeVisible()
  await expect(detail.getByText('只修改我自己的补充。', { exact: true })).toBeVisible()
  await expect(detail.getByText('只修改我自己的评论。', { exact: true })).toBeVisible()
})

test('草稿照片确认后保存、刷新恢复、续写后发布', async ({ page }) => {
  await page.goto('/drafts')
  await page.locator('.main-column').getByRole('button', { name: '记一件小事', exact: true }).click()
  let composer = page.locator('.composer-modal')
  await composer.getByRole('button', { name: '共同记录', exact: true }).click()
  await composer.getByLabel('给这件事起个名字').fill('自动保存的海边回忆')
  await composer.getByLabel('从你的视角开始，朋友可以接着补充').fill('先记下第一段。')
  await composer.getByLabel('从相册选择照片', { exact: true }).setInputFiles(resolve('public/images/coast.jpg'))
  await expect(composer.getByAltText('待发布照片')).toBeVisible()
  await expect(composer.getByRole('button', { name: '保存草稿', exact: true })).toBeDisabled()
  await confirmPhotoReview(composer)
  await composer.getByRole('button', { name: '保存草稿', exact: true }).click()
  await expect(composer).not.toBeVisible()

  await page.reload()
  const draft = page.locator('[data-draft-id]').filter({ hasText: '自动保存的海边回忆' })
  await expect(draft).toBeVisible()
  await expect(draft.getByAltText('草稿照片，仅本人可见')).toBeVisible()
  await draft.getByRole('button', { name: '继续写', exact: true }).click()
  composer = page.getByRole('dialog', { name: '继续写草稿' })
  await expect(composer.getByAltText('待发布照片')).toBeVisible()
  await composer.getByLabel('从你的视角开始，朋友可以接着补充').fill('刷新后接着写完，并发布。')
  await expect(composer.getByText('草稿已保存', { exact: true })).toBeVisible({ timeout: 10000 })
  await composer.getByRole('button', { name: '发布', exact: true }).click()
  await expect(composer).not.toBeVisible()
  await expect(page.locator('[data-draft-id]')).toHaveCount(0)

  await page.goto('/')
  await expect(page.getByRole('button', { name: '自动保存的海边回忆', exact: true })).toBeVisible()
})

test('自定义圈子、邀请注册、成员权限与退出后隔离', async ({ page, browser }) => {
  await page.goto('/circles')
  await page.getByRole('button', { name: '新建圈子', exact: true }).click()
  const create = page.getByRole('dialog', { name: '建一个属于你们的圈子' })
  await create.getByLabel('圈子名字').fill('走走停停 · 自动测试')
  await create.getByLabel('这里会装下什么故事？').fill('随便起一个名字，不按学校阶段划分。')
  await create.getByRole('button', { name: '创建圈子', exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/circles/[0-9]+$'))
  await expect(
    page.getByRole('heading', { name: '走走停停 · 自动测试', exact: true }),
  ).toBeVisible()
  const circleId = Number(page.url().split('/').at(-1))
  await page.getByRole('button', { name: '留下第一段回忆', exact: true }).click()
  const composer = page.locator('.composer-modal')
  await composer.getByLabel('给这件事起个名字').fill('只有圈内能看到的记录')
  await composer.getByLabel('从你的视角开始，朋友可以接着补充').fill('这条内容不能跨圈泄露。')
  await composer.getByRole('button', { name: '发布', exact: true }).click()
  await expect(composer).not.toBeVisible()
  const postId = Number(await page.locator('[data-post-id]').first().getAttribute('data-post-id'))
  await page.locator('.circle-manager-menu > summary').click()
  await clickCircleManagement(page, '邀请朋友')
  const invite = page.getByRole('dialog', { name: '好朋友，就差你了' })
  const inviteUrl = await invite.getByLabel('邀请链接').inputValue()
  expect(inviteUrl).toContain('/invite/')
  await invite.getByRole('button', { name: '关闭', exact: true }).click()
  const other = await browser.newContext()
  const friend = await other.newPage()
  await friend.goto(inviteUrl)
  await expect(friend.getByLabel('朋友怎么称呼你')).toBeVisible()
  const name = 'e2e_' + Date.now()
  await friend.getByLabel('朋友怎么称呼你').fill('新朋友测试')
  await friend.getByLabel('创建账号', { exact: true }).fill(name)
  await friend.getByLabel('设置密码', { exact: true }).fill('FriendTest2026!')
  await friend.getByLabel('确认密码', { exact: true }).fill('FriendTest2026!')
  await friend.getByLabel('我是谁 · 申请说明').fill('我是新朋友测试，邀请我加入的人认识我。')
  await friend.getByRole('button', { name: '注册并申请加入' }).click()
  await expect(friend).toHaveURL(/\/join-requests\?request=\d+$/)
  await approvePending(page.request, other.request, circleId)
  await friend.reload()
  await friend.getByRole('link', { name: '进入圈子', exact: true }).click()
  await expect(friend).toHaveURL(new RegExp('/circles/' + circleId + '$'))
  await expect(
    friend.getByRole('button', { name: '只有圈内能看到的记录', exact: true }),
  ).toBeVisible()
  const me = await (await other.request.get('http://127.0.0.1:5174/api/auth/me')).json()
  await page.reload()
  await page.getByRole('button', { name: /2 位成员/ }).click()
  await page.getByRole('button', { name: '移出新朋友测试', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '移出「新朋友测试」？' })
    .getByRole('button', { name: '移出圈子', exact: true })
    .click()
  await expect(
    page.getByRole('dialog', { name: '圈子里的我们' }).getByText('新朋友测试', { exact: true }),
  ).not.toBeVisible()
  const denied = await other.request.get('http://127.0.0.1:5174/api/posts/' + postId)
  expect(denied.status()).toBe(404)
  const inaccessible = await other.request.get('http://127.0.0.1:5174/api/circles/' + circleId)
  expect(inaccessible.status()).toBe(404)
  expect(me.displayName).toBe('新朋友测试')
  await other.close()
})

test('已有账号登录后可以通过邀请链接加入圈子', async ({ page, browser }) => {
  await page.goto('/circles/1')
  await page.locator('.circle-manager-menu > summary').click()
  await clickCircleManagement(page, '邀请朋友')
  const invitation = page.getByRole('dialog', { name: '好朋友，就差你了' })
  const inviteUrl = await invitation.getByLabel('邀请链接').inputValue()
  await invitation.getByRole('button', { name: '关闭', exact: true }).click()

  const friendContext = await browser.newContext()
  const friend = await friendContext.newPage()
  const username = 'existing_' + Date.now()
  const password = 'Existing2026!'
  await friend.goto('/register')
  await friend.getByLabel('朋友怎么称呼你').fill('已有账号测试')
  await friend.getByLabel('创建账号', { exact: true }).fill(username)
  await friend.getByLabel('设置密码', { exact: true }).fill(password)
  await friend.getByLabel('确认密码', { exact: true }).fill(password)
  await friend.getByRole('button', { name: '创建我的账号', exact: true }).click()
  await expect(friend).toHaveURL(
    (url) => url.pathname === '/profile' && url.searchParams.get('welcome') === '1',
  )

  await friend.getByRole('button', { name: '设置', exact: true }).click()
  await friend
    .getByRole('dialog', { name: '空间设置' })
    .getByRole('button', { name: '退出登录', exact: true })
    .click()
  await expect(friend).toHaveURL((url) => url.pathname === '/login')
  await friend.goto(inviteUrl)
  await friend.getByRole('link', { name: '已经有账号？先登录', exact: true }).click()
  await expect(friend).toHaveURL(
    (url) => url.pathname === '/login' && url.searchParams.has('redirect'),
  )
  await friend.getByLabel('账号', { exact: true }).fill(username)
  await friend.getByLabel('密码', { exact: true }).fill(password)
  await friend.getByRole('button', { name: '走进我们的空间', exact: true }).click()
  await expect(friend).toHaveURL(inviteUrl)
  await friend.getByLabel('我是谁 · 申请说明').fill('我是已有账号测试')
  await friend.getByRole('button', { name: '提交入圈申请', exact: true }).click()
  await expect(friend).toHaveURL(/\/join-requests\?request=\d+$/)
  await approvePending(page.request, friendContext.request, 1)
  await friend.reload()
  await friend.getByRole('link', { name: '进入圈子', exact: true }).click()
  await expect(friend).toHaveURL((url) => url.pathname === '/circles/1')
  await expect(friend.getByRole('heading', { name: '周末出逃计划', exact: true })).toBeVisible()
  await friendContext.close()
})

test('圈主可以编辑资料、归档并恢复圈子', async ({ page }) => {
  await page.goto('/circles/1')
  await page.getByText('圈子管理', { exact: true }).click()
  await clickCircleManagement(page, '编辑圈子')
  const edit = page.getByRole('dialog', { name: '编辑圈子资料' })
  await edit.getByLabel('圈子名称', { exact: true }).fill('周末出逃计划 · 已编辑')
  await edit.getByLabel('圈子介绍', { exact: true }).fill('圈子资料更新后仍保留原来的成员和记录。')
  await edit.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: '周末出逃计划 · 已编辑', exact: true }),
  ).toBeVisible()
  if ((await page.locator('.circle-manager-menu').getAttribute('open')) === null)
    await page.locator('.circle-manager-menu > summary').click()
  await clickCircleManagement(page, '归档')
  await page
    .getByRole('alertdialog', { name: '归档这个圈子？' })
    .getByRole('button', { name: '归档圈子', exact: true })
    .click()
  await expect(
    page.getByText('这个圈子已归档，内容仍可查看，发布和邀请暂时关闭。', { exact: true }),
  ).toBeVisible()
  if ((await page.locator('.circle-manager-menu').getAttribute('open')) === null)
    await page.locator('.circle-manager-menu > summary').click()
  await clickCircleManagement(page, '恢复')
  await expect(
    page.getByText('这个圈子已归档，内容仍可查看，发布和邀请暂时关闭。', { exact: true }),
  ).not.toBeVisible()
})

test('管理员公告与邀请历史在圈内正常维护', async ({ page }) => {
  await page.goto('/circles/1')
  await page.getByRole('button', { name: '编辑公告', exact: true }).click()
  const announcement = page.getByLabel('圈内公告内容')
  await announcement.fill('本周六一起散步，地点稍后确认。')
  await page.getByRole('button', { name: '保存公告', exact: true }).click()
  await expect(page.getByText('本周六一起散步，地点稍后确认。', { exact: true })).toBeVisible()

  await page.getByText('圈子管理', { exact: true }).click()
  await clickCircleManagement(page, '邀请朋友')
  await expect(page.getByRole('dialog', { name: '好朋友，就差你了' })).toBeVisible()
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  if ((await page.locator('.circle-manager-menu').getAttribute('open')) === null)
    await page.locator('.circle-manager-menu > summary').click()
  await clickCircleManagement(page, '管理邀请')
  const records = page.getByRole('dialog', { name: '圈子邀请记录' })
  const newest = records.locator('.border-b').first()
  await expect(newest).toBeVisible()
  await newest.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(newest).toContainText('已撤销')
})

test('手机 390px 和窄屏 320px 无横向溢出，可打开发布框', async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await expect(page.locator('.hero')).toBeVisible()
    await expect(page.locator('.mobile-nav')).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBeTruthy()
    await page.locator('.quick-composer').getByRole('button', { name: '记一件小事', exact: true }).click()
    const dialog = page.locator('.composer-modal')
    await expect(dialog).toBeVisible()
    expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy()
    await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  }
})

test('首页可访问性与照片筛选', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-post-id]').first()).toBeVisible()
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(results.violations).toEqual([])
  const response = await page.request.get('/api/posts?photosOnly=true')
  expect(response.ok()).toBeTruthy()
  const data = await response.json()
  expect(data.items.length).toBeGreaterThan(0)
  expect(data.items.every((post: { images: unknown[] }) => post.images.length > 0)).toBeTruthy()
})

test('个人资料修改后刷新仍存在，登出后不暴露原来的页面', async ({ page }) => {
  await page.goto('/profile')
  await page.getByRole('button', { name: '编辑资料', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '编辑个人资料' })
  await dialog.getByLabel('一句话介绍自己').fill('测试更新：和朋友一起，把小事记下来。')
  await dialog.getByRole('button', { name: '保存资料', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await page.reload()
  await expect(
    page.getByText('测试更新：和朋友一起，把小事记下来。', { exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page
    .getByRole('dialog', { name: '空间设置' })
    .getByRole('button', { name: '退出登录', exact: true })
    .click()
  await expect(page).toHaveURL(new RegExp('/login$'))
  await expect(page.locator('[data-post-id]')).toHaveCount(0)
  await page.getByLabel('账号', { exact: true }).fill('demo')
  await page.getByLabel('密码', { exact: true }).fill('badpassword')
  await page.getByRole('button', { name: '走进我们的空间' }).click()
  await expect(page.getByRole('alert')).toContainText('账号或密码不正确')
})
