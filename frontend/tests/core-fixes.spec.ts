import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function write(request: APIRequestContext, path: string, data?: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response.json()
}
async function fresh(page: Page) {
  const suffix = randomUUID().slice(0, 8)
  await write(page.request, '/api/auth/register', {
    username: 'core_' + suffix,
    password: 'CoreFixTest2026!',
    confirmPassword: 'CoreFixTest2026!',
    displayName: '回归检查',
  })
  const circle = await write(page.request, '/api/circles', {
    name: '朋友的小圈子',
    description: '',
    coverKey: 'coast',
  })
  const post = await write(page.request, '/api/posts', {
    kind: 'NOTE',
    visibility: 'CIRCLE',
    circleId: circle.id,
    title: '值得保留的一天',
    body: '几句真实的话，一起留在这里。',
    timeLabel: '',
    location: '',
    linkUrl: '',
    mediaIds: [],
  })
  return { circle, post }
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
}

test('记录信息同行、列表没有整屏占位，详情操作在桌面手机均不挤压', async ({ page }, info) => {
  await fresh(page)
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const card = page.locator('[data-post-id]').first()
    await expect(card).toBeVisible()
    const metrics = await card.evaluate((node) => {
      const identity = node.querySelector('.post-identity')!
      const info = identity.querySelector('.post-identity-line')!.getBoundingClientRect()
      const meta = identity.querySelector('.post-meta')!.getBoundingClientRect()
      const list = document.querySelector('.stable-record-list')!
      const children = [...list.children].map((child) => child.getBoundingClientRect())
      return {
        display: getComputedStyle(identity).display,
        inline: Math.abs(info.top - meta.top) < 12,
        minHeight: getComputedStyle(list).minHeight,
        extra:
          list.getBoundingClientRect().bottom - Math.max(...children.map((rect) => rect.bottom)),
      }
    })
    expect(metrics.display).toBe('flex')
    if (width === 1440) expect(metrics.inline).toBe(true)
    expect(metrics.minHeight).toBe('0px')
    expect(metrics.extra).toBeLessThan(45)
    await noOverflow(page)
    await card.getByRole('button', { name: '聊聊，查看评论，0 条' }).click()
    const dialog = page.getByRole('dialog', { name: '小小日常', exact: true })
    await expect(dialog).toBeVisible()
    expect(
      await dialog
        .locator('.post-detail-author')
        .evaluate((node) => getComputedStyle(node).display),
    ).toBe('flex')
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    const share = await dialog.getByRole('button', { name: '分享链接', exact: true }).boundingBox()
    const author = await dialog.locator('.post-identity').boundingBox()
    expect(share).toBeTruthy()
    expect(author).toBeTruthy()
    expect(
      share!.x >= author!.x + author!.width - 1 || share!.y >= author!.y + author!.height - 1,
    ).toBe(true)
    const innerGap = await dialog.evaluate((node) => {
      const inner = node.querySelector('.modal-inner')!
      const form = inner.querySelector('form')!
      return inner.getBoundingClientRect().bottom - form.getBoundingClientRect().bottom
    })
    expect(innerGap).toBeLessThan(40)
    if (width === 390 || width === 1440)
      await page.screenshot({ path: info.outputPath('detail-' + width + '.png') })
    await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  }
})

test('新建收藏夹保留原收藏与范围，手机表单、返回入口和铃铛布局可用', async ({ page }, info) => {
  const { post } = await fresh(page)
  // 收藏采用 PUT，使用当前会话的 CSRF。
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  await expect(
    await page.request.put('/api/posts/' + post.id + '/bookmark', {
      data: { active: true },
      headers: { [csrf.headerName]: csrf.token },
    }),
  ).toBeOK()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/saved')
    await expect(page.locator('[data-post-id]')).toHaveCount(1)
    await page.getByRole('button', { name: '新建收藏夹', exact: true }).click()
    await page.getByLabel('收藏夹名称', { exact: true }).fill('旅行回忆 ' + width)
    if (width === 390 || width === 1440)
      await page.screenshot({ path: info.outputPath('folder-form-' + width + '.png') })
    await noOverflow(page)
    const folderModal = page.getByRole('dialog', { name: '新建收藏夹', exact: true })
    for (const button of await folderModal.locator('.bookmark-folder-modal-actions > button').all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await page.getByRole('button', { name: '保存收藏夹', exact: true }).click()
    await expect(folderModal).not.toBeVisible()
    await expect(page.getByRole('combobox', { name: '选择收藏夹', exact: true })).toContainText(
      '全部收藏',
    )
    await expect(page.locator('[data-post-id]')).toHaveCount(1)
    await page.reload()
    await expect(page.locator('[data-post-id]')).toHaveCount(1)
    if (width === 390 || width === 1440)
      await page.screenshot({ path: info.outputPath('saved-' + width + '.png') })
    await page.goto('/security')
    const back = page.getByRole('link', { name: '回到我的空间', exact: true })
    await expect(back).toBeVisible()
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(
      await back.evaluate((node) => parseFloat(getComputedStyle(node).fontSize)),
    ).toBeGreaterThanOrEqual(14)
    await page.getByRole('button', { name: '查看通知', exact: true }).click()
    if (width < 700) await expect(page).toHaveURL(/notifications/)
    else {
      const panel = page.getByRole('region', { name: '通知预览', exact: true })
      const category = panel.getByRole('combobox', { name: '通知分类', exact: true })
      const groups = page.getByRole('group', { name: '通知分组', exact: true })
      await expect(groups.getByRole('button')).toHaveCount(3)
      await groups.getByRole('button', { name: '圈子动态', exact: true }).click()
      await category.click()
      const menu = page.getByRole('listbox', { name: '通知分类', exact: true })
      await expect(menu.getByRole('option')).toHaveCount(5)
      for (const option of await menu.getByRole('option').all()) {
        expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        expect(await option.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      }
      await page.keyboard.press('Escape')
      await expect(panel).toBeVisible()
      await page.screenshot({ path: info.outputPath('bell-desktop.png') })
    }
    await noOverflow(page)
  }
})

test('草稿页操作留出间距并适应手机，安装说明和写作入口均可使用', async ({ page }, info) => {
  await fresh(page)
  for (const width of [320, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/drafts')
    const actions = page.locator('.draft-page-actions')
    await expect(actions.getByRole('button', { name: '写一件小事', exact: true })).toBeVisible()
    const boxes = await Promise.all(
      (await actions.locator(':scope > .button').all()).map((control) => control.boundingBox()),
    )
    expect(boxes).toHaveLength(3)
    for (let index = 0; index < boxes.length; index++) {
      const box = boxes[index]!
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      if (index > 0) {
        const previous = boxes[index - 1]!
        expect(
          box.x >= previous.x + previous.width + 9 || box.y >= previous.y + previous.height + 9,
        ).toBe(true)
      }
    }
    await noOverflow(page)
    if (width === 390 || width === 1440)
      await page.screenshot({ path: info.outputPath('draft-actions-' + width + '.png') })
    await expect(actions.getByRole('link', { name: '共同回忆协作', exact: true })).toHaveAttribute(
      'href',
      '/draft-collaborations',
    )
  }
  await page
    .locator('.draft-page-actions')
    .getByRole('button', { name: '添加到手机桌面', exact: true })
    .click()
  const installation = page.getByRole('dialog', { name: '把之间放到手机桌面', exact: true })
  await expect(installation).toBeVisible()
  await installation.getByRole('button', { name: '知道了', exact: true }).click()
  await expect(installation).not.toBeVisible()
  await page
    .locator('.draft-page-actions')
    .getByRole('button', { name: '写一件小事', exact: true })
    .click()
  await expect(page.getByRole('dialog', { name: '记一件小事', exact: true })).toBeVisible()
})

for (const touch of [false, true]) {
  test.describe(touch ? '手机浏览器选择菜单' : '桌面浏览器选择菜单', () => {
    test.use({ hasTouch: touch, isMobile: touch })
    test('私信设置菜单在弹窗内可点选、键盘收起并保存原字段', async ({ page }, info) => {
      await fresh(page)
      await page.setViewportSize({ width: touch ? 390 : 1440, height: 900 })
      await page.goto('/messages')
      await page.getByRole('button', { name: '接收设置', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: '私信接收设置', exact: true })
      const select = dialog.getByRole('combobox', { name: '谁可以给我发消息', exact: true })
      await expect(select).toBeEnabled()
      await expect(select).toHaveText('圈友直接聊天，陌生人先申请')
      if (touch) await select.tap()
      else await select.click()
      const menu = dialog.getByRole('listbox', { name: '谁可以给我发消息', exact: true })
      await expect(menu).toBeVisible()
      await expect(menu.getByRole('option')).toHaveCount(3)
      const onlyFriends = menu.getByRole('option', { name: '只接收当前圈友', exact: true })
      expect(
        await onlyFriends.evaluate((node) => {
          const bounds = node.getBoundingClientRect()
          return node.contains(
            document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2),
          )
        }),
      ).toBe(true)
      await page.screenshot({
        path: info.outputPath(touch ? 'message-select-mobile.png' : 'message-select-desktop.png'),
      })
      if (touch) await onlyFriends.tap()
      else await onlyFriends.click()
      await expect(select).toHaveText('只接收当前圈友')
      await select.press('Enter')
      await expect(menu).toBeVisible()
      await select.press('Escape')
      await expect(menu).toHaveCount(0)
      await expect(dialog).toBeVisible()
      await dialog.getByRole('button', { name: '保存接收设置', exact: true }).click()
      await expect(dialog).not.toBeVisible()
      expect((await (await page.request.get('/api/messages/settings')).json()).receiveMode).toBe(
        'CIRCLE',
      )
      await noOverflow(page)
      await page.reload()
      await page.getByRole('button', { name: '接收设置', exact: true }).click()
      await expect(select).toHaveText('只接收当前圈友')
    })
    test('公告管理状态使用统一菜单，筛选参数、键盘及手机范围正确', async ({ page }, info) => {
      await write(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
      await page.setViewportSize({ width: touch ? 320 : 1440, height: 900 })
      await page.goto('/admin')
      const select = page.getByRole('combobox', { name: '管理公告状态', exact: true })
      await expect(select).toHaveText('全部公告')
      await select.click()
      const menu = page.getByRole('listbox', { name: '管理公告状态', exact: true })
      await expect(menu).toBeVisible()
      const bounds = (await menu.boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(12)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(touch ? 308 : 1428)
      await page.screenshot({
        path: info.outputPath(touch ? 'admin-select-mobile.png' : 'admin-select-desktop.png'),
      })
      const filtered = page.waitForResponse((response) => {
        const url = new URL(response.url())
        return (
          url.pathname === '/api/admin/announcements' && url.searchParams.get('status') === 'DRAFT'
        )
      })
      if (touch) await menu.getByRole('option', { name: '草稿', exact: true }).tap()
      else {
        await select.press('ArrowDown')
        await select.press('Enter')
      }
      expect((await filtered).ok()).toBe(true)
      await expect(select).toHaveText('草稿')
      await expect(select).toBeFocused()
      await noOverflow(page)
    })
  })
}

test('申请通知定位首批之外的申请，圈外待审用户没有管理或内容权限', async ({
  page,
  browser,
  baseURL,
}) => {
  const { circle, post } = await fresh(page)
  const context = await browser.newContext({ baseURL })
  try {
    const invitation = await write(page.request, '/api/circles/' + circle.id + '/invites')
    const suffix = randomUUID().slice(0, 8)
    const applicant = await write(context.request, '/api/auth/register', {
      username: 'pending_' + suffix,
      password: 'CoreFixTest2026!',
      confirmPassword: 'CoreFixTest2026!',
      displayName: '等待确认的朋友',
      invitation: invitation.token,
      joinMessage: '我是一起旅行的朋友',
    })
    const own = await (await context.request.get('/api/join-requests')).json()
    const request = own.items[0]
    expect(request?.status).toBe('PENDING')
    expect(applicant).toBeTruthy()
    const path = '/api/circles/' + circle.id + '/join-requests/' + request.id
    await expect(await page.request.get(path)).toBeOK()
    expect((await context.request.get(path)).status()).toBe(404)
    expect((await context.request.get('/api/posts/' + post.id)).status()).toBe(404)
    expect((await context.request.get('/api/circles/' + circle.id + '/photos')).status()).toBe(404)
    // 模拟目标不在首批，详情仍走真实后端鉴权接口。
    await page.route('**/api/circles/' + circle.id + '/join-requests?**', (route) =>
      route.fulfill({ json: { items: [], nextCursor: null } }),
    )
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/circles/' + circle.id + '/requests?request=' + request.id)
      const card = page.locator('#join-request-' + request.id)
      await expect(card).toContainText('我是一起旅行的朋友')
      await expect(card).toHaveClass(/join-highlight/)
      await expect(
        card.getByRole('button', { name: '通过等待确认的朋友的申请', exact: true }),
      ).toBeVisible()
      await noOverflow(page)
    }
  } finally {
    await context.close()
  }
})
