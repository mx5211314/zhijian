import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { selectOption } from './helpers/select-option'
import AxeBuilder from '@axe-core/playwright'

async function write(request: APIRequestContext, path: string, data: unknown, method = 'POST') {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.fetch(path, {
    method,
    data,
    headers: { [csrf.headerName]: csrf.token },
  })
  expect(
    response.ok(),
    path + ' ' + response.status() + ' ' + (response.ok() ? '' : await response.text()),
  ).toBe(true)
  return response.headers()['content-type']?.includes('json') ? response.json() : undefined
}
async function login(request: APIRequestContext) {
  const config = await (await request.get('/api/auth/config')).json()
  expect(config.demo).toBe(true)
  return write(request, '/api/auth/login', { username: config.username, password: config.password })
}
async function follow(page: Page, path: string) {
  await page.evaluate((to) => {
    const app = document.querySelector('#app') as Element & {
      __vue_app__?: {
        config: { globalProperties: { $router: { resolve: (to: string) => { href: string } } } }
      }
    }
    const a = document.createElement('a')
    a.href = app.__vue_app__!.config.globalProperties.$router.resolve(to).href
    a.style.cssText = 'position:fixed;top:4px;right:4px;z-index:9999;background:white;padding:10px'
    a.textContent = '检查页面跳转'
    a.dataset.reviewNavigation = 'true'
    a.addEventListener('click', (event) => {
      event.preventDefault()
      const app = document.querySelector('#app') as Element & {
        __vue_app__?: {
          config: { globalProperties: { $router: { push: (to: string) => Promise<unknown> } } }
        }
      }
      void app.__vue_app__!.config.globalProperties.$router.push(to)
    })
    document.body.append(a)
  }, path)
  await page.locator('[data-review-navigation]').click()
  await expect(page).toHaveURL(new URL(path, page.url()).href)
  await page.locator('[data-review-navigation]').evaluate((node) => node.remove())
}
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

test('邀请切换链接后刷新圈名与申请目标', async ({ page }) => {
  await login(page.request)
  const suffix = randomUUID().slice(0, 6)
  const first = await write(page.request, '/api/circles', {
    name: '邀请甲' + suffix,
    description: '',
    coverKey: 'forest',
  })
  const second = await write(page.request, '/api/circles', {
    name: '邀请乙' + suffix,
    description: '',
    coverKey: 'coast',
  })
  const a = await write(page.request, '/api/circles/' + first.id + '/invites', {})
  const b = await write(page.request, '/api/circles/' + second.id + '/invites', {})
  await page.goto('/invite/' + a.token)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(first.name)
  await follow(page, '/invite/' + b.token)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(second.name)
})

test('关闭反馈详情后迟到响应不会重新打开弹窗', async ({ page }) => {
  await login(page.request)
  const row = await write(page.request, '/api/feedback', {
    category: 'DISPLAY_ISSUE',
    description: '迟到详情检查',
    pagePath: '/feedback',
  })
  const gate = deferred(),
    started = deferred()
  await page.route('**/api/feedback/' + row.id, async (route) => {
    const response = await route.fetch()
    started.resolve()
    await gate.promise
    await route.fulfill({ response })
  })
  await page.goto('/feedback?id=' + row.id)
  await started.promise
  await page.getByRole('button', { name: '返回反馈列表', exact: true }).click()
  await expect(page).toHaveURL(/\/feedback$/)
  gate.resolve()
  await expect(page.getByRole('region', { name: '提交新反馈', exact: true })).toBeVisible()
  await expect.poll(() => page.locator('dialog[open]').count()).toBe(0)
  await page.waitForTimeout(150)
  await expect(page.locator('dialog[open]')).toHaveCount(0)
})

test('后台快速切换反馈状态后迟到列表不覆盖新筛选', async ({ page }) => {
  await login(page.request)
  const gate = deferred(),
    started = deferred()
  const row = (id: number, status: string) => ({
    id,
    userId: 1,
    category: 'DISPLAY_ISSUE',
    description: status === 'PENDING' ? '旧的待处理内容' : '当前已解决内容',
    pagePath: '/',
    hasScreenshot: false,
    status,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  })
  await page.route('**/api/admin/feedback**', async (route) => {
    if (new URL(route.request().url()).searchParams.get('status') === 'PENDING') {
      started.resolve()
      await gate.promise
      return route.fulfill({ json: { items: [row(810, 'PENDING')], nextCursor: null } })
    }
    return route.fulfill({ json: { items: [row(811, 'RESOLVED')], nextCursor: null } })
  })
  await page.goto('/admin/feedback')
  await started.promise
  await page
    .getByRole('navigation', { name: '反馈状态筛选', exact: true })
    .getByRole('button', { name: '已解决', exact: true })
    .click()
  await expect(page.getByText('当前已解决内容', { exact: true })).toBeVisible()
  gate.resolve()
  await page.waitForTimeout(150)
  await expect(page.getByText('当前已解决内容', { exact: true })).toBeVisible()
  await expect(page.getByText('旧的待处理内容', { exact: true })).toHaveCount(0)
})

test('协作选择成员失败后重试重新读取所选圈友', async ({ page }) => {
  const me = await login(page.request)
  const circles = await (await page.request.get('/api/circles')).json()
  const circle = circles.find((c: { ownerId: number }) => c.ownerId === me.id)
  const draft = await write(page.request, '/api/drafts', {
    revision: 0,
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '成员失败重试' + randomUUID().slice(0, 6),
    body: '保留已选草稿',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
    mentionUserIds: [],
  })
  let failing = true
  await page.route('**/api/circles/' + circle.id + '/members', (route) =>
    failing
      ? route.fulfill({ status: 503, json: { message: '圈友读取暂时失败' } })
      : route.continue(),
  )
  await page.goto('/draft-collaborations')
  await selectOption(
    page.getByRole('combobox', { name: '选择共同回忆草稿', exact: true }),
    String(draft.id),
  )
  await expect(page.getByRole('alert')).toContainText('圈友读取暂时失败')
  failing = false
  await page.getByRole('button', { name: /重试.*(?:圈友|协作与草稿)/ }).click()
  await expect(page.getByRole('checkbox').first()).toBeVisible()
})

test('帮助搜索的浏览器返回恢复地址、输入和结果', async ({ page }) => {
  await page.goto('/help?query=照片')
  await expect(page.getByLabel('搜索帮助', { exact: true })).toHaveValue('照片')
  await page.getByLabel('搜索帮助', { exact: true }).fill('账号')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page).toHaveURL(/query=/)
  await follow(page, '/help?query=圈子')
  await expect(page.getByLabel('搜索帮助', { exact: true })).toHaveValue('圈子')
  await page.goBack()
  await expect(page.getByLabel('搜索帮助', { exact: true })).toHaveValue('账号')
})

test('回忆小游戏从故事素材填写标准答案后真实创建，修改可保存', async ({ page }) => {
  await login(page.request)
  const circles = await (await page.request.get('/api/circles')).json()
  const circle = circles.find((c: { name: string }) => c.name === '周末出逃计划')
  const post = await write(page.request, '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '小游戏素材' + randomUUID().slice(0, 5),
    body: '故事主人公是小林。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  await page.goto('/circles/' + circle.id + '/memory-games')
  await page.getByRole('button', { name: '发起小游戏', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '发起回忆小游戏', exact: true })
  await modal.getByLabel('小游戏标题', { exact: true }).fill('猜猜主人公')
  await modal.getByLabel('给朋友的提示', { exact: true }).fill('你记得是谁吗')
  await selectOption(modal.getByRole('combobox', { name: '玩法', exact: true }), 'STORY_MATCH')
  await modal.getByRole('button').filter({ hasText: post.title }).click()
  await modal.getByLabel('正确答案', { exact: true }).fill('小林')
  await modal.getByRole('button', { name: '创建小游戏', exact: true }).click()
  await expect(page).toHaveURL(/\/memory-games\/\d+$/)
  await expect(page.getByRole('heading', { name: '猜猜主人公', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '编辑', exact: true }).click()
  const edit = page.getByRole('dialog', { name: '编辑回忆小游戏', exact: true })
  await edit.getByLabel('小游戏标题', { exact: true }).fill('猜猜主人公已修改')
  await expect(edit.getByLabel('正确答案', { exact: true })).toHaveValue('小林')
  await edit.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(page.getByRole('heading', { name: '猜猜主人公已修改', exact: true })).toBeVisible()
})

test('协作详情首次失败后可原位重试，失权后清除文字且允许返回', async ({ page }) => {
  const f = await fixtures(page.request)
  const path = '/api/drafts/collaboration/' + f.collab.id
  let status = 503
  await page.route('**' + path, (route) =>
    status
      ? route.fulfill({
          status,
          json: { message: status === 503 ? '协作服务暂时不可用' : '协作不可访问' },
        })
      : route.continue(),
  )
  await page.goto('/draft-collaborations/' + f.collab.id)
  await expect(page.getByRole('alert')).toContainText('协作服务暂时不可用')
  await expect(page.getByText('请确认你仍是圈子成员并在协作邀请名单中。')).toHaveCount(0)
  status = 0
  await page.getByRole('button', { name: '重新加载协作内容', exact: true }).click()
  await expect(page.getByRole('heading', { name: '逐页协作检查', exact: true })).toBeVisible()
  await page.getByLabel('新增故事分段', { exact: true }).fill('尚未保存的协作文字')
  status = 404
  await page.getByRole('button', { name: '刷新协作内容', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('协作不可访问')
  await expect(page.getByLabel('新增故事分段')).toHaveCount(0)
  await page.getByRole('link', { name: '返回协作列表', exact: true }).click()
  await expect(page).toHaveURL(/\/draft-collaborations$/)
})

test('小游戏素材失败可重试，重试后仍保留未保存确认，取消不丢输入', async ({ page }) => {
  const f = await fixtures(page.request)
  let failing = true
  await page.route('**/api/circles/' + f.circle.id + '/photos**', (route) =>
    failing
      ? route.fulfill({ status: 503, json: { message: '小游戏素材暂时不可用' } })
      : route.continue(),
  )
  await page.goto('/circles/' + f.circle.id + '/memory-games')
  await page.getByRole('button', { name: '发起小游戏', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '发起回忆小游戏', exact: true })
  await expect(modal.getByRole('alert')).toContainText('小游戏素材暂时不可用')
  await expect(modal.getByText(/暂时没有可选择的/)).toHaveCount(0)
  await modal.getByLabel('小游戏标题', { exact: true }).fill('重试期间输入的标题')
  failing = false
  await modal.getByRole('button', { name: '重试加载素材', exact: true }).click()
  await expect(modal.getByText('正在读取题目与素材…')).toHaveCount(0)
  await modal.getByRole('button', { name: '取消', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', { name: '放弃这次题目修改？', exact: true })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: '继续编辑', exact: true }).click()
  await expect(modal.getByLabel('小游戏标题', { exact: true })).toHaveValue('重试期间输入的标题')
  await modal.getByRole('button', { name: '取消', exact: true }).click()
  await confirmation.getByRole('button', { name: '放弃修改', exact: true }).click()
  await expect(modal).toHaveCount(0)
})

test('小游戏成员保存失败保留答案，慢保存禁用输入且成功后刷新可回读', async ({
  page,
  browser,
  baseURL,
}) => {
  const f = await fixtures(page.request)
  const member = await browser.newContext({ baseURL })
  try {
    await write(member.request, '/api/auth/login', {
      username: f.friend.username,
      password: 'Between2026!',
    })
    const memberPage = await member.newPage()
    const path = '/api/circles/' + f.circle.id + '/memory-games/' + f.game.game.id
    let failing = true
    const started = deferred(),
      gate = deferred()
    await memberPage.route('**' + path + '/submission', async (route) => {
      if (failing) return route.fulfill({ status: 503, json: { message: '答案暂时没有保存成功' } })
      started.resolve()
      await gate.promise
      await route.continue()
    })
    await memberPage.goto(path.replace('/api', ''))
    await expect(memberPage.getByRole('button', { name: '编辑', exact: true })).toHaveCount(0)
    const input = memberPage.getByRole('textbox', { name: '我们的回忆', exact: true })
    await input.fill('海边')
    await memberPage.getByRole('link', { name: '返回回忆小游戏', exact: true }).click()
    await memberPage
      .getByRole('alertdialog', { name: '离开前还有未保存的内容' })
      .getByRole('button', { name: '继续编辑', exact: true })
      .click()
    await expect(input).toHaveValue('海边')
    await memberPage.getByRole('button', { name: '保存我的答案', exact: true }).click()
    await expect(memberPage.getByRole('alert')).toContainText('答案暂时没有保存成功')
    await expect(input).toHaveValue('海边')
    failing = false
    await memberPage.getByRole('button', { name: '保存我的答案', exact: true }).click()
    await started.promise
    await expect(input).toBeDisabled()
    gate.resolve()
    await expect(memberPage.locator('.memory-games-page').getByRole('status')).toContainText('你的答案已保存')
    await memberPage.reload()
    await expect(input).toHaveValue('海边')
    const detail = await (await member.request.get(path)).json()
    expect(detail.items[0].answer ?? null).toBeNull()
    expect(detail.items[0].story ?? null).toBeNull()
    expect(detail.mySubmission.answers).toEqual(['海边'])
  } finally {
    await member.close()
  }
})

for (const width of [320, 390, 430, 1440])
  test(
    width + 'px：小游戏照片与故事表单可操作、图片可读、无溢出且关闭可恢复焦点',
    async ({ page }, info) => {
      const f = await fixtures(page.request)
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/circles/' + f.circle.id + '/memory-games')
      const opener = page.getByRole('button', { name: '发起小游戏', exact: true })
      await opener.click()
      const modal = page.getByRole('dialog', { name: '发起回忆小游戏', exact: true })
      const photo = modal.locator('.memory-game-material').first()
      await expect(photo).toBeVisible()
      await expect
        .poll(() =>
          photo.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth),
        )
        .toBeGreaterThan(0)
      await photo.click()
      await modal.getByLabel('小游戏标题', { exact: true }).fill('四档宽度照片小游戏')
      await modal.getByLabel('给朋友的提示', { exact: true }).fill('你还记得这张照片吗')
      await modal.getByLabel('正确答案', { exact: true }).fill('山野之间')
      await modal.getByLabel('最初展示照片比例（%）', { exact: true }).fill('35')
      await expect(modal.getByRole('button', { name: '创建小游戏', exact: true })).toBeEnabled()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true)
      expect(await modal.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      const audit = await new AxeBuilder({ page })
        .include('.memory-game-editor')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
      expect(
        audit.violations.map((item) => ({
          id: item.id,
          targets: item.nodes.map((node) => node.target),
        })),
      ).toEqual([])
      await modal.getByLabel('正确答案', { exact: true }).scrollIntoViewIfNeeded()
      await page.screenshot({ path: info.outputPath('game-editor-' + width + '.png') })
      await modal.getByRole('button', { name: '创建小游戏', exact: true }).click()
      await expect(page).toHaveURL(/\/memory-games\/\d+$/)
      await expect
        .poll(() =>
          page
            .getByAltText('圈内回忆照片')
            .evaluate((image) => (image as HTMLImageElement).naturalWidth),
        )
        .toBeGreaterThan(0)
      await page.getByRole('button', { name: '编辑', exact: true }).click()
      const edit = page.getByRole('dialog', { name: '编辑回忆小游戏', exact: true })
      await expect(edit.getByLabel('正确答案', { exact: true })).toHaveValue('山野之间')
      await expect(edit.getByLabel('最初展示照片比例（%）')).toHaveValue('35')
      await edit.getByRole('button', { name: '取消', exact: true }).click()
      await expect(edit).toHaveCount(0)
      await expect(page.getByRole('alertdialog')).toHaveCount(0)
      await expect(page.getByRole('button', { name: '编辑', exact: true })).toBeFocused()
    },
  )

test('长期保存快速切换范围后迟到的全部记录不串入已保护范围', async ({ page }) => {
  await login(page.request)
  const gate = deferred(),
    started = deferred()
  const row = (id: number, saved: boolean) => ({
    id,
    title: saved ? '已保护的一条记录' : '旧的未保护记录',
    body: '范围切换核对',
    kind: 'NOTE',
    saved,
    createdAt: new Date().toISOString(),
    occurredOn: null,
  })
  await page.route('**/api/preservation/records**', async (route) => {
    if (new URL(route.request().url()).searchParams.get('filter') === 'saved')
      return route.fulfill({ json: { items: [row(9001, true)] } })
    started.resolve()
    await gate.promise
    return route.fulfill({ json: { items: [row(9002, false)] } })
  })
  await page.goto('/preservation')
  await started.promise
  // 首屏其他设置加载完后范围才出现；先释放首屏，随后拦截手动全部读取。
  gate.resolve()
  await expect(page.getByRole('button', { name: '已标记保存', exact: true })).toBeVisible()
  const old = deferred(),
    requested = deferred()
  await page.unroute('**/api/preservation/records**')
  await page.route('**/api/preservation/records**', async (route) => {
    if (new URL(route.request().url()).searchParams.get('filter') === 'saved')
      return route.fulfill({ json: { items: [row(9001, true)] } })
    requested.resolve()
    await old.promise
    return route.fulfill({ json: { items: [row(9002, false)] } })
  })
  await page.getByRole('button', { name: '本人可读记录', exact: true }).click()
  await requested.promise
  await page.getByRole('button', { name: '已标记保存', exact: true }).click()
  await expect(page.getByText('已保护的一条记录', { exact: true })).toBeVisible()
  old.resolve()
  await page.waitForTimeout(150)
  await expect(page.getByText('已保护的一条记录', { exact: true })).toBeVisible()
  await expect(page.getByText('旧的未保护记录', { exact: true })).toHaveCount(0)
})

type Visit = { name: string; path: string; text?: string }
async function fixtures(request: APIRequestContext) {
  const me = await login(request)
  const circles = await (await request.get('/api/circles')).json()
  const circle = circles.find((c: { ownerId: number }) => c.ownerId === me.id)
  const members = await (await request.get('/api/circles/' + circle.id + '/members')).json()
  const friend = members.find((m: { user: { id: number } }) => m.user.id !== me.id).user
  const post = await write(request, '/api/posts', {
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '逐页检查故事' + randomUUID().slice(0, 5),
    body: '用于本机页面交互复查。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
    mentionUserIds: [],
  })
  const draft = await write(request, '/api/drafts', {
    revision: 0,
    kind: 'MEMORY',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '逐页协作检查',
    body: '页面切换与草稿内容',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
    mentionUserIds: [],
  })
  const collab = await write(request, '/api/drafts/collaboration/from/' + draft.id, {
    collaboratorIds: [friend.id],
  })
  const invitation = await write(request, '/api/circles/' + circle.id + '/invites', {})
  const relationship = await write(request, '/api/relationship-archives', {
    friendName: '逐页朋友档案',
    friendUserId: friend.id,
    firstMetOn: '2020-05-01',
    firstMetPlace: '公园',
    meetingVisibility: 'FRIEND',
    revision: 0,
  })
  const call = await write(request, '/api/circles/' + circle.id + '/memory-calls', {
    title: '逐页回忆征集',
    prompt: '写一段记得的故事',
    deadline: new Date(Date.now() + 86400000).toISOString(),
    revealMode: 'SEALED',
  })
  const game = await write(request, '/api/circles/' + circle.id + '/memory-games', {
    kind: 'STORY_MATCH',
    title: '逐页小游戏',
    prompt: '这段故事在哪里发生',
    revealAt: new Date(Date.now() + 86400000).toISOString(),
    items: [{ sourcePostId: post.id, clue: '我们的回忆', answer: '海边', story: '一起记得的下午' }],
  })
  const book = await write(request, '/api/memory-books', {
    kind: 'TOPIC',
    title: '逐页回忆册',
    circleId: circle.id,
    generate: false,
  })
  return { me, circle, friend, post, draft, collab, invitation, relationship, call, game, book }
}

for (const width of [320, 390, 430, 1440])
  test(
    width + 'px：逐页打开全部路由与圈内页面，核对返回、布局与运行错误',
    async ({ page }, info) => {
      test.setTimeout(300000)
      const reviewDirectory = resolve(process.env.BETWEEN_PAGE_REVIEW_DIR ?? '../runtime/all-pages-review-20261210')
      mkdirSync(reviewDirectory, { recursive: true })
      if (process.env.BETWEEN_PAGE_REVIEW_SCREENSHOTS === '1') mkdirSync(resolve(reviewDirectory, 'images'), { recursive: true })
      const f = await fixtures(page.request)
      await page.setViewportSize({ width, height: 950 })
      const visits: Visit[] = [
        { name: '首页', path: '/' },
        { name: '圈子列表', path: '/circles' },
        { name: '全部工具', path: '/tools' },
        { name: '圈子主页', path: '/circles/' + f.circle.id },
        { name: '共同回忆', path: '/memories' },
        { name: '收藏', path: '/saved' },
        { name: '时间轴', path: '/memories/timeline' },
        { name: '圈子待办', path: '/circle-todos' },
        { name: '欢迎页', path: '/circles/' + f.circle.id + '/welcome' },
        { name: '共同习惯', path: '/circles/' + f.circle.id + '/habits' },
        { name: '征集列表', path: '/circles/' + f.circle.id + '/memory-calls' },
        { name: '征集详情', path: '/circles/' + f.circle.id + '/memory-calls/' + f.call.call.id },
        { name: '小游戏列表', path: '/circles/' + f.circle.id + '/memory-games' },
        { name: '小游戏详情', path: '/circles/' + f.circle.id + '/memory-games/' + f.game.game.id },
        { name: '小游戏失效详情', path: '/circles/' + f.circle.id + '/memory-games/999999' },
        { name: '个人胶囊', path: '/capsules' },
        { name: '圈内胶囊', path: '/capsules?circle=' + f.circle.id },
        { name: '关系列表', path: '/relationships' },
        { name: '关系详情', path: '/relationships/' + f.relationship.id },
        { name: '收到的关系分享', path: '/relationships?view=received' },
        { name: '关系分享失效详情', path: '/relationships/shared/999999' },
        { name: '私信', path: '/messages' },
        { name: '私信失效会话', path: '/messages/999999' },
        { name: '发现', path: '/discover' },
        { name: '作者失效空间', path: '/discover/authors/page-review-missing' },
        { name: '回忆册书架', path: '/memory-books' },
        { name: '回忆册详情', path: '/memory-books?book=' + f.book.book.id },
        { name: '个人导出', path: '/data-export' },
        { name: '导入迁移', path: '/data-migration' },
        { name: '长期保存', path: '/preservation' },
        { name: '个人空间', path: '/profile' },
        { name: '个人心情', path: '/mood-journals' },
        { name: '回收站', path: '/trash' },
        { name: '草稿', path: '/drafts' },
        { name: '本机写作', path: '/offline' },
        { name: '协作列表', path: '/draft-collaborations' },
        { name: '协作详情', path: '/draft-collaborations/' + f.collab.id },
        { name: '通知', path: '/notifications?tab=responses' },
        { name: '通知设置', path: '/notifications?settings=1' },
        { name: '入圈申请', path: '/join-requests' },
        { name: '管理申请', path: '/circles/' + f.circle.id + '/requests' },
        { name: '账号安全', path: '/security' },
        { name: '社区安全', path: '/community-safety' },
        { name: '反馈', path: '/feedback' },
        { name: '帮助', path: '/help' },
        { name: '帮助文章', path: '/help/upload-failed' },
        { name: '管理公告', path: '/admin' },
        { name: '管理邮箱', path: '/admin?section=mail' },
        { name: '管理帮助', path: '/admin/help' },
        { name: '管理反馈', path: '/admin/feedback' },
        { name: '管理运维', path: '/admin/operations' },
        { name: '登录', path: '/login' },
        { name: '注册', path: '/register' },
        { name: '恢复码找回', path: '/recover' },
        { name: '邮箱找回', path: '/recover/email' },
        { name: '邀请', path: '/invite/' + f.invitation.token },
        { name: '失效分享', path: '/share/page-review-missing' },
        { name: '隐私', path: '/privacy' },
        { name: '约定', path: '/terms' },
        { name: '404', path: '/page-review-missing' },
        ...[
          'all',
          'memories',
          'activities',
          'photos',
          'mood-journals',
          'files',
          'ledgers',
          'checklists',
          'polls',
          'anniversaries',
          'footprints',
          'items',
        ].map((tab) => ({
          name: '圈内页面 ' + tab,
          path: '/circles/' + f.circle.id + '?tab=' + tab,
        })),
      ]
      const errors: string[] = [],
        outcomes: { name: string; path: string; issue?: string }[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      for (const visit of visits) {
        await test.step(visit.name, async () => {
          try {
            await page.goto(visit.path)
            await expect(page.locator('h1:visible, [role="alert"]:visible').first()).toBeVisible()
            await expect
              .poll(() => page.locator('[role="status"][aria-busy="true"]:visible').count(), {
                timeout: 15000,
              })
              .toBe(0)
            const overflow = await page.evaluate(() => ({
              width: innerWidth,
              scroll: document.documentElement.scrollWidth,
              items: [...document.querySelectorAll('body *')]
                .filter((e) => {
                  const r = e.getBoundingClientRect()
                  return (
                    r.width > 0 &&
                    r.right > innerWidth + 2 &&
                    getComputedStyle(e).position !== 'fixed'
                  )
                })
                .slice(0, 6)
                .map((e) => ({ tag: e.tagName, cls: e.className })),
            }))
            expect(overflow.scroll, JSON.stringify(overflow)).toBeLessThanOrEqual(width + 1)
            expect(new URL(page.url()).pathname).toBe(new URL(visit.path, page.url()).pathname)
            if (process.env.BETWEEN_PAGE_REVIEW_SCREENSHOTS === '1') {
              await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].filter(image => image.getBoundingClientRect().top < innerHeight).map(image => image.decode().catch(() => {}))) })
              await page.screenshot({ path: resolve(reviewDirectory, 'images', visit.name.replaceAll(' ', '-') + '-' + width + '.png'), fullPage: true })
            }
            outcomes.push(visit)
          } catch (cause) {
            outcomes.push({ ...visit, issue: String(cause) })
            await page
              .screenshot({ path: info.outputPath(visit.name.replaceAll(' ', '-') + '.png') })
              .catch(() => {})
          }
          writeFileSync(
            resolve(reviewDirectory, 'pages-' + width + '.json'),
            JSON.stringify({ width, outcomes, errors }, null, 2),
          )
        })
      }
      writeFileSync(
        resolve(reviewDirectory, 'pages-' + width + '.json'),
        JSON.stringify({ width, outcomes, errors }, null, 2),
      )
      expect(
        outcomes.filter((item) => item.issue),
        JSON.stringify(outcomes.filter((item) => item.issue)),
      ).toEqual([])
      expect(errors).toEqual([])
    },
  )
