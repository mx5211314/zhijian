import { test, expect, type APIRequestContext } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { resolve } from 'node:path'

async function write(
  request: APIRequestContext,
  method: 'post' | 'patch',
  path: string,
  data: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function mailCode(request: APIRequestContext, email: string, before = 0) {
  let code = ''
  await expect
    .poll(
      async () => {
        const mailbox = await (
          await request.get('http://127.0.0.1:18084/messages?email=' + encodeURIComponent(email))
        ).json()
        const message = mailbox.messages
          .filter((item: { receivedAt: number }) => item.receivedAt >= before)
          .at(-1)
        code = message?.code ?? ''
        return code.length
      },
      { timeout: 10000 },
    )
    .toBe(6)
  return code
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5174')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
})

test('假 SMTP 完整绑定邮箱、申请找回、错误重试与新密码登录，旧会话和验证码失效', async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  const username = 'mail_' + Date.now(),
    email = username + '@example.test',
    password = 'OriginalMail2026!'
  await expect(
    await write(page.request, 'post', '/api/auth/register', {
      username,
      password,
      confirmPassword: password,
      displayName: '邮箱验证朋友',
    }),
  ).toBeOK()
  await page.goto('/security')
  const panel = page.getByRole('region', { name: '找回邮箱' })
  await panel.getByLabel('常用邮箱', { exact: true }).fill(email)
  await panel.getByLabel('确认当前密码以管理邮箱', { exact: true }).fill(password)
  await panel.getByRole('button', { name: '发送绑定验证码', exact: true }).click()
  const bindCode = await mailCode(page.request, email)
  await panel.getByLabel('邮箱验证码', { exact: true }).fill(bindCode)
  await panel.getByRole('button', { name: '验证并绑定邮箱', exact: true }).click()
  await expect(panel.getByText('已验证', { exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: '管理找回邮箱', exact: true })).toBeVisible()
  await expect(panel.getByLabel('绑定新的邮箱', { exact: true })).toHaveCount(0)
  const settings = await (await page.request.get('/api/auth/email')).json()
  expect(settings.bound).toBe(true)
  expect(JSON.stringify(settings)).not.toContain(email)
  expect((await (await page.request.get('/api/auth/me')).json()).emailAddress).toBeUndefined()
  await panel.screenshot({ path: testInfo.outputPath('email-bound.png') })
  const oldSession = await browser.newContext({ baseURL })
  try {
    await expect(
      await write(oldSession.request, 'post', '/api/auth/login', { username, password }),
    ).toBeOK()
    await page.goto('/profile')
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await page
      .getByRole('dialog', { name: '空间设置' })
      .getByRole('button', { name: '退出登录', exact: true })
      .click()
    await page.goto('/recover/email')
    await page.getByLabel('账号', { exact: true }).fill(username)
    await page.getByLabel('已验证的邮箱', { exact: true }).fill(email)
    const before = Date.now()
    const requestCode = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith('/api/auth/email-recovery/code'),
    )
    await page.getByRole('button', { name: '发送找回验证码', exact: true }).click()
    const challenge = await (await requestCode).json()
    const code = await mailCode(page.request, email, before)
    await page
      .getByLabel('邮箱验证码', { exact: true })
      .fill(code === '000000' ? '111111' : '000000')
    await page.getByLabel('新密码', { exact: true }).fill('RecoveredMail2026!')
    await page.getByLabel('确认新密码', { exact: true }).fill('RecoveredMail2026!')
    await page.getByRole('button', { name: '验证并重设密码', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('验证码不正确')
    await page.getByLabel('邮箱验证码', { exact: true }).fill(code)
    await page.getByRole('button', { name: '验证并重设密码', exact: true }).click()
    await expect(page).toHaveURL(
      (url) => url.pathname === '/login' && url.searchParams.get('changed') === '1',
    )
    expect((await oldSession.request.get('/api/auth/me')).status()).toBe(401)
    const replay = await write(page.request, 'post', '/api/auth/email-recovery/reset', {
      challengeId: challenge.challengeId,
      code,
      newPassword: 'Replay2026!',
      confirmPassword: 'Replay2026!',
    })
    expect(replay.status()).toBe(400)
    await page.getByLabel('密码', { exact: true }).fill('RecoveredMail2026!')
    await page.getByRole('button', { name: '走进我们的空间', exact: true }).click()
    await expect(page).toHaveURL((url) => url.pathname === '/')
  } finally {
    await oldSession.close()
  }
})

test('未知账号申请不暴露存在性、没有测试验证码接口、邮件表单窄屏可访问', async ({ page }) => {
  await page.goto('/recover/email')
  const email = 'unknown_' + Date.now() + '@example.test'
  await page.getByLabel('账号', { exact: true }).fill('missing_' + Date.now())
  await page.getByLabel('已验证的邮箱', { exact: true }).fill(email)
  await page.getByRole('button', { name: '发送找回验证码', exact: true }).click()
  await expect(
    page.getByRole('status').filter({ hasText: '如果账号与已验证邮箱匹配' }),
  ).toBeVisible()
  const inbox = await (
    await page.request.get('http://127.0.0.1:18084/messages?email=' + encodeURIComponent(email))
  ).json()
  expect(inbox.messages).toEqual([])
  expect((await page.request.get('/api/auth/email-recovery/code')).status()).not.toBe(200)
  await page.setViewportSize({ width: 320, height: 640 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(audit.violations).toEqual([])
})

test('个人封面可选择预览、调整焦点、保存和刷新，恢复默认后旧地址失效', async ({
  page,
}, testInfo) => {
  await expect(
    await write(page.request, 'post', '/api/auth/login', {
      username: 'demo',
      password: 'Between2026!',
    }),
  ).toBeOK()
  await page.goto('/profile')
  await page.getByRole('button', { name: '更换封面', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '给自己的空间换张封面' })
  await editor
    .getByLabel('选择个人封面照片', { exact: true })
    .setInputFiles(resolve('public/images/coast.jpg'))
  await expect(editor.getByRole('button', { name: '更换封面照片', exact: true })).toBeEnabled()
  await editor.getByRole('slider', { name: /调整个人封面显示位置/ }).fill('72')
  await editor.screenshot({ path: testInfo.outputPath('personal-cover-editor.png') })
  await editor.getByRole('button', { name: '保存封面', exact: true }).click()
  await expect(editor).not.toBeVisible()
  const me = await (await page.request.get('/api/auth/me')).json()
  expect(me.profileCoverPosition).toBe(72)
  expect(me.profileCoverUrl).toMatch(/^\/api\/media\//)
  await page.reload()
  await expect(page.getByAltText('个人空间的自定义封面')).toHaveAttribute('src', me.profileCoverUrl)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.getByRole('button', { name: '更换封面', exact: true }).click()
  expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await expect(editor.getByRole('slider', { name: /调整个人封面显示位置/ })).toHaveValue('72')
  await editor.getByRole('button', { name: '恢复默认森林', exact: true }).click()
  await editor.getByRole('button', { name: '保存封面', exact: true }).click()
  await expect(editor).not.toBeVisible()
  expect((await page.request.get(me.profileCoverUrl)).status()).toBe(404)
})

test('登录 Logo 只占图标尺寸且居中对齐，圈子头像文字不换行不重叠', async ({ page }, testInfo) => {
  await page.goto('/login')
  await expect(page.locator('.login-brand .brand-symbol')).toBeVisible()
  const brand = await page.locator('.login-brand').evaluate((element) => {
    const icon = element.querySelector('img')!.getBoundingClientRect(),
      text = element.querySelector('span')!.getBoundingClientRect()
    return {
      width: icon.width,
      height: icon.height,
      difference: Math.abs(icon.y + icon.height / 2 - text.y - text.height / 2),
      stray: [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join(''),
    }
  })
  expect(brand.width).toBe(44)
  expect(brand.height).toBe(44)
  expect(brand.difference).toBeLessThan(2)
  expect(brand.stray).not.toContain('>')
  await page.screenshot({ path: testInfo.outputPath('login-fixed-logo.png') })
  await expect(
    await write(page.request, 'post', '/api/auth/login', {
      username: 'demo',
      password: 'Between2026!',
    }),
  ).toBeOK()
  const creation = await write(page.request, 'post', '/api/circles', {
    name: '头像完整显示验收',
    description: '',
    coverKey: 'forest',
  })
  await expect(creation).toBeOK()
  const circle = await creation.json()
  for (const [index, name] of ['苗', '小李子'].entries()) {
    const invitation = await (
      await write(page.request, 'post', '/api/circles/' + circle.id + '/invites', {})
    ).json()
    const registration = await write(page.request, 'post', '/api/auth/register', {
      username: 'face' + index + '_' + Date.now(),
      password: 'Faces2026!',
      confirmPassword: 'Faces2026!',
      displayName: name,
      invitation: invitation.token,
      joinMessage: '我是头像排版测试的朋友 ' + name,
    })
    await expect(registration).toBeOK()
    const registered = await registration.json()
    await expect(
      await write(page.request, 'post', '/api/auth/login', {
        username: 'demo',
        password: 'Between2026!',
      }),
    ).toBeOK()
    await expect(
      await write(
        page.request,
        'post',
        '/api/circles/' + circle.id + '/join-requests/' + registered.joinRequestId + '/decision',
        { decision: 'APPROVE' },
      ),
    ).toBeOK()
  }
  await page.goto('/circles')
  const card = page.locator('.circle-card').filter({ hasText: '头像完整显示验收' })
  const stack = card.locator('.avatar-stack')
  await expect(stack.locator('.avatar-text').filter({ hasText: '小李子' })).toHaveText('小李子')
  const layout = await stack.locator('.avatar').evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect(),
        text = element.querySelector('.avatar-text')
      return {
        left: rect.left,
        right: rect.right,
        textWidth: text?.scrollWidth,
        width: element.clientWidth,
        lineHeight: text && getComputedStyle(text).lineHeight,
        height: text?.getBoundingClientRect().height,
      }
    }),
  )
  for (let index = 1; index < layout.length; index++)
    expect(layout[index]!.left).toBeGreaterThanOrEqual(layout[index - 1]!.right)
  for (const item of layout)
    if (item.textWidth) expect(item.textWidth).toBeLessThanOrEqual(item.width)
  await card.screenshot({ path: testInfo.outputPath('circle-avatars-fixed.png') })
})
