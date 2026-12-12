import { openAccessibility } from './helpers/accessibility'
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'

const widths = [320, 390, 430, 1440]
async function write(page: Page, path: string, data: unknown) {
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const result = await page.request.post('/api' + path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(result).toBeOK()
  return result.json()
}
async function login(page: Page) {
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page, '/auth/login', { username: 'demo', password: 'Between2026!' })
}
async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-between-ready', 'true')
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true)
}
async function axe(page: Page, selector = 'main') {
  const result = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(result.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([])
}

test('认证四档宽度保留独立外壳，手机首屏包含账号密码及登录按钮', async ({ page }, info) => {
  const measurements = []
  for (const width of widths) {
    await page.setViewportSize({ width, height: 820 })
    for (const path of ['/login', '/register', '/recover', '/recover/email']) {
      await ready(page, path)
      await expect(page.locator('.topbar, .mobile-nav, .sidebar')).toHaveCount(0)
      await noOverflow(page)
      if (path === '/login') {
        const submit = page.locator('form button[type="submit"]').first()
        if (width < 768) await expect(submit).toBeInViewport()
        measurements.push({ width, path, title: await page.locator('main h1').boundingBox(), submit: await submit.boundingBox() })
        if (width === 390 || width === 1440) await page.screenshot({ path: info.outputPath('login-' + width + '.png') })
      }
    }
  }
  await info.attach('认证布局', { body: JSON.stringify(measurements), contentType: 'application/json' })
})

test('首页安全提醒与简洁模式保留一级标题和圈子中性文案，安全播报通过检查', async ({ page }, info) => {
  await login(page)
  const measurements = []
  for (const width of widths) {
    await page.setViewportSize({ width, height: 820 })
    await ready(page, '/')
    await expect(page.locator('.account-security-notice')).toBeVisible()
    await expect(page.locator('main h1')).toHaveCount(1)
    await expect(page.locator('main h1')).toHaveAccessibleName(/平常日子，\s*值得一页。/)
    await expect(page.locator('#home-record-heading')).toHaveText('日子，一页页地过。')
    await expect(page.locator('.post-card').first()).toBeVisible()
    await noOverflow(page)
    measurements.push({ width, firstPost: await page.locator('.post-card').first().boundingBox() })
    if (width === 390 || width === 1440) await page.screenshot({ path: info.outputPath('home-' + width + '.png') })
  }
  await axe(page)
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /简洁首页/ }).check()
  await page.keyboard.press('Escape')
  await expect(page.locator('main h1')).toHaveText('最近，大家过得怎么样？')
  await expect(page.locator('.home-easy-entry')).not.toContainText('家人')
  await info.attach('首页布局', { body: JSON.stringify(measurements), contentType: 'application/json' })
})

test('空圈子收起公告和空卡，管理员仍可添加公告；首条记录提前', async ({ page }, info) => {
  await login(page)
  const circle = await write(page, '/circles', { name: '层级验收 ' + randomUUID().slice(0, 6), description: '朋友的自定义空间', coverKey: 'forest' })
  await write(page, '/posts', { kind: 'NOTE', visibility: 'CIRCLE', circleId: circle.id, title: '值得留下的日常', body: '散步回来，记下今天的阳光。', timeLabel: '', location: '', linkUrl: '', mediaIds: [] })
  const measurements = []
  for (const width of widths) {
    await page.setViewportSize({ width, height: 820 })
    await ready(page, '/circles/' + circle.id)
    await expect(page.locator('.circle-home-attention-compact')).toBeVisible()
    await expect(page.locator('.circle-home-announcement')).toHaveCount(0)
    await expect(page.locator('.circle-home-attention')).not.toContainText('暂无待处理')
    const first = page.locator('.post-card').first()
    await expect(first).toBeVisible()
    const bounds = (await first.boundingBox())!
    if (width < 768) expect(bounds.y).toBeLessThan(1000)
    measurements.push({ width, firstPost: bounds, compact: await page.locator('.circle-home-attention').boundingBox() })
    await noOverflow(page)
    if (width === 390 || width === 1440) await page.screenshot({ path: info.outputPath('circle-' + width + '.png') })
  }
  await page.locator('.circle-manager-menu summary').click()
  await page.getByRole('button', { name: '添加公告', exact: true }).click()
  await page.getByLabel('圈内公告内容').fill('下一次见面，带上好心情。')
  await page.getByRole('button', { name: '保存公告', exact: true }).click()
  await expect(page.getByRole('region', { name: '圈内公告' })).toContainText('下一次见面，带上好心情。')
  await page.reload()
  await expect(page.getByRole('region', { name: '圈内公告' })).toContainText('下一次见面，带上好心情。')
  await info.attach('圈子布局', { body: JSON.stringify(measurements), contentType: 'application/json' })
})

test('侧栏保留三个核心入口，发现由键盘展开且常用圈子优先', async ({ page }) => {
  await login(page)
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    await ready(page, '/')
    await noOverflow(page)
    const mobile = page.getByRole('navigation', { name: '移动导航', exact: true })
    if (width < 541) {
      await expect(page.locator('.sidebar')).toBeHidden()
      await expect(mobile.locator(':scope > a, :scope > button')).toHaveCount(5)
      expect(await mobile.locator('.mobile-nav-label').allTextContents()).toEqual([
        '日常', '圈子', '发布', '回忆', '我的',
      ])
      await page.locator('.app-utilities > summary').click()
      const utilities = page.getByLabel('更多功能入口')
      await expect(utilities.getByRole('link', { name: '发现公开分享', exact: true })).toBeVisible()
      continue
    }
    await expect(page.locator('.sidebar')).toBeVisible()
    const compose = page.locator('.sidebar').getByRole('button', { name: '记一件小事', exact: true })
    await expect(compose).toBeVisible()
    expect((await compose.boundingBox())!.width).toBeGreaterThanOrEqual(44)
    const navigation = page.getByRole('navigation', { name: '主导航', exact: true })
    await expect(navigation.locator(':scope > .nav-link')).toHaveCount(3)
    await expect(navigation.getByRole('link', { name: '去发现', exact: true })).toHaveCount(0)
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await ready(page, '/')
  const navigation = page.getByRole('navigation', { name: '主导航', exact: true })
  const group = navigation.locator('details').filter({ has: page.getByText('我的记录', { exact: true }) })
  const trigger = group.locator('summary')
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(group).toHaveAttribute('open', '')
  const circleBox = (await page.locator('.sidebar-circles').boundingBox())!
  expect(circleBox.y).toBeLessThan((await trigger.boundingBox())!.y)
  await group.getByRole('link', { name: '我的收藏', exact: true }).click()
  await expect(page).toHaveURL(/[/]saved$/)
  await expect(group).toHaveAttribute('open', '')
  await expect(group.getByRole('link', { name: '我的收藏' })).toHaveAttribute('aria-current', 'page')
  const discoveryGroup = navigation.locator('details').filter({ has: page.getByText('发现与帮助', { exact: true }) })
  const discoveryTrigger = discoveryGroup.locator('summary')
  await discoveryTrigger.focus()
  await page.keyboard.press('Enter')
  await expect(discoveryGroup).toHaveAttribute('open', '')
  await discoveryGroup.getByRole('link', { name: '去发现', exact: true }).click()
  await expect(page).toHaveURL(/[/]discover$/)
  await expect(page.getByRole('heading', { name: '去发现', exact: true })).toBeVisible()
})

test('通知三项直接入口和全部八类下拉保持深链，四档无溢出且键盘可用', async ({ page }, info) => {
  await login(page)
  const measurements = []
  for (const width of widths) {
    await page.setViewportSize({ width, height: 820 })
    await ready(page, '/notifications')
    const tabs = page.getByRole('group', { name: '通知分类', exact: true })
    await expect(tabs.locator(':scope > button')).toHaveCount(3)
    const bounds = (await tabs.boundingBox())!
    expect(bounds.height, JSON.stringify({ width, bounds, elements: await tabs.locator(':scope > *').evaluateAll(nodes => nodes.map(node => ({ text: node.textContent, width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height, font: getComputedStyle(node).fontSize, display: getComputedStyle(node).display }))) })).toBeLessThan(width < 768 ? 150 : 120)
    measurements.push({ width, tabs: bounds })
    await noOverflow(page)
    if (width === 390) await page.screenshot({ path: info.outputPath('notifications-390.png') })
  }
  const select = page.getByRole('combobox', { name: '其他提醒', exact: true })
  for (const [value, label] of [['comments', '评论与回复'], ['mentions', '@提及'], ['contributions', '共同回忆补充'], ['activities', '活动报名'], ['requests', '入圈申请'], ['occasions', '活动与纪念日'], ['capsules', '时间胶囊'], ['items', '共享物品与借还']]) {
    await select.click()
    await page.getByRole('option', { name: new RegExp('^' + label) }).click()
    await expect(page).toHaveURL(new RegExp('tab=' + value))
    await expect(select).toContainText(label)
    await noOverflow(page)
  }
  await select.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/tab=comments/)
  await expect(select).toBeFocused()
  await info.attach('通知布局', { body: JSON.stringify(measurements), contentType: 'application/json' })
})

test('个人内容提前且收藏草稿直接可达，安全入口展开后可用', async ({ page }, info) => {
  await login(page)
  const measurements = []
  for (const width of widths) {
    await page.setViewportSize({ width, height: 820 })
    await ready(page, '/profile')
    const shortcuts = page.getByRole('navigation', { name: '个人常用入口', exact: true })
    await expect(shortcuts.getByRole('link')).toHaveCount(2)
    expect((await shortcuts.boundingBox())!.height).toBeLessThan(100)
    measurements.push({ width, shortcuts: await shortcuts.boundingBox(), heading: await page.locator('.profile-posts-heading').boundingBox() })
    await noOverflow(page)
    if (width === 390) await page.screenshot({ path: info.outputPath('profile-390.png') })
  }
  await page.locator('.profile-tools-compact summary').click()
  await page.getByRole('navigation', { name: '个人工具与账号', exact: true }).getByRole('link', { name: /账号安全/ }).click()
  await expect(page.getByRole('heading', { name: '账号安全', exact: true })).toBeVisible()
  await info.attach('个人页布局', { body: JSON.stringify(measurements), contentType: 'application/json' })
})

test('个人工具深链在手机保持“我的”当前态，协作工具归属对应主入口', async ({ page }) => {
  await login(page)
  const paths = [
    '/community-safety',
    '/mood-journals',
    '/data-migration',
    '/data-export',
    '/trash',
  ]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    for (const path of paths) {
      await ready(page, path)
      if (width < 768) {
        const personalLink = page.getByRole('navigation', { name: '移动导航' }).getByRole('link', { name: '我的' })
        await expect(personalLink).toHaveAttribute('aria-current', 'page')
        await expect(personalLink).toHaveClass(/active/)
      }
      await noOverflow(page)
    }
  }
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    for (const path of ['/circle-todos', '/capsules?circle=1']) {
      await ready(page, path)
      if (width < 768) {
        const circleLink = page.getByRole('navigation', { name: '移动导航' }).getByRole('link', { name: '圈子' })
        await expect(circleLink).toHaveAttribute('aria-current', 'page')
        await expect(circleLink).toHaveClass(/active/)
      }
      await noOverflow(page)
    }
    for (const path of ['/draft-collaborations', '/capsules']) {
      await ready(page, path)
      if (width < 768) {
        const memoriesLink = page.getByRole('navigation', { name: '移动导航' }).getByRole('link', { name: '回忆' })
        await expect(memoriesLink).toHaveAttribute('aria-current', 'page')
        await expect(memoriesLink).toHaveClass(/active/)
      }
      await noOverflow(page)
    }
  }
})

test('发布先书写再选范围，底栏隐藏，矮视口按钮可命中，草稿刷新可恢复', async ({ page }, info) => {
  await login(page)
  await page.setViewportSize({ width: 390, height: 820 })
  await ready(page, '/')
  await page.locator('.quick-composer').getByRole('button', { name: '记一件小事', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '记一件小事', exact: true })
  await expect(page.locator('.mobile-nav')).toBeHidden()
  const body = editor.getByRole('textbox', { name: '今天有什么想留住的？', exact: true })
  await expect(body).toBeEnabled()
  expect(await body.evaluate(node => !!(node.compareDocumentPosition(document.querySelector('.type-picker')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true)
  await expect(editor.locator('.composer-current-scope')).toContainText('只有你能看到')
  const title = '层级草稿-' + randomUUID().slice(0, 6)
  await editor.locator('.composer-options summary').click()
  await editor.getByRole('textbox', { name: '标题（可以不写）' }).fill(title)
  await body.fill('先写下一句话，范围保持私密。')
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 320 ? 430 : 820 })
    const save = editor.getByRole('button', { name: '保存草稿', exact: true })
    await expect(save).toBeInViewport()
    expect(await save.evaluate(node => { const r = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })).toBe(true)
    await noOverflow(page)
    if (width === 390) await page.screenshot({ path: info.outputPath('composer-390.png') })
  }
  await editor.getByRole('button', { name: '保存草稿', exact: true }).click()
  await expect(editor).toBeHidden()
  await page.setViewportSize({ width: 390, height: 820 })
  await expect(page.locator('.mobile-nav')).toBeVisible()
  await ready(page, '/drafts')
  const draft = page.locator('main article').filter({ hasText: title })
  await expect(draft).toBeVisible()
  await draft.getByRole('button', { name: /继续写/ }).click()
  await expect(page.getByRole('dialog', { name: '继续写草稿', exact: true }).getByRole('textbox', { name: '今天有什么想留住的？' })).toHaveValue('先写下一句话，范围保持私密。')
})

test('私信说明与时间通过无障碍检查，大字高对比通知布局不溢出', async ({ page }) => {
  await login(page)
  await ready(page, '/messages')
  await axe(page)
  await ready(page, '/notifications')
  await openAccessibility(page)
  await page.getByRole('checkbox', { name: /大字和大按钮/ }).check()
  await page.getByRole('checkbox', { name: /高对比度/ }).check()
  await page.keyboard.press('Escape')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 820 })
    await noOverflow(page)
    await expect(page.getByRole('combobox', { name: '其他提醒', exact: true })).toBeVisible()
  }
})
