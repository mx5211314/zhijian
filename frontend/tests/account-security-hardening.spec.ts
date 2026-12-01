import { test, expect, type APIRequestContext, type BrowserContext } from '@playwright/test'

const password = 'HardenedAccount2026!'
async function write(
  request: APIRequestContext,
  method: 'post' | 'delete',
  path: string,
  data: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function register(context: BrowserContext) {
  const username = 'harden_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  expect(
    (
      await write(context.request, 'post', '/api/auth/register', {
        username,
        password,
        confirmPassword: password,
        displayName: '账号安全补强',
      })
    ).status(),
  ).toBe(200)
  return username
}
async function mailboxCode(request: APIRequestContext, email: string) {
  const mailbox = process.env.ACCOUNT_SECURITY_MAILBOX_URL ?? 'http://127.0.0.1:18084'
  let code = ''
  await expect
    .poll(async () => {
      const response = await request.get(mailbox + '/messages?email=' + encodeURIComponent(email))
      const result = await response.json()
      code = result.messages.at(-1)?.code ?? ''
      return code.length
    })
    .toBe(6)
  return code
}

test('登录错误达到上限后显示限流，正确密码也不能绕过，其他账号仍可登录', async ({
  page,
  browser,
  baseURL,
}) => {
  const username = await register(page.context())
  const visitor = await browser.newContext({ baseURL })
  try {
    for (let i = 0; i < 8; i++) {
      const response = await write(visitor.request, 'post', '/api/auth/login', {
        username,
        password: 'wrong',
      })
      expect(response.status()).toBe(401)
    }
    const login = await visitor.newPage()
    await login.goto('/login')
    await login.getByLabel('账号', { exact: true }).fill(username)
    await login.getByLabel('密码', { exact: true }).fill(password)
    const limited = login.waitForResponse(
      (response) => response.url().endsWith('/api/auth/login') && response.status() === 429,
    )
    await login.getByRole('button', { name: '走进我们的空间', exact: true }).click()
    expect((await limited).headers()['retry-after']).toBe('900')
    await expect(login.locator('form').getByRole('alert')).toContainText('15 分钟后重试')
    await expect(login).toHaveURL(new RegExp('/login$'))
    expect((await visitor.request.get('/api/auth/me')).status()).toBe(401)
    const another = await register(visitor)
    expect(another).not.toBe(username)
    expect((await visitor.request.get('/api/auth/me')).status()).toBe(200)
    expect((await page.request.get('/api/auth/me')).status()).toBe(200)
  } finally {
    await visitor.close()
  }
})

test('邮箱更换先验证新地址，错误验证码保留旧邮箱，成功才写审计且凭据不泄漏', async ({ page }) => {
  const username = await register(page.context())
  const original = username + '@example.test'
  const replacement = 'new_' + username + '@example.test'
  const request = await write(page.request, 'post', '/api/auth/email/code', {
    email: original,
    currentPassword: password,
  })
  expect(request.status()).toBe(200)
  const challenge = await request.json()
  const originalCode = await mailboxCode(page.request, original)
  expect(
    (
      await write(page.request, 'post', '/api/auth/email/verify', {
        challengeId: challenge.challengeId,
        code: originalCode,
        currentPassword: password,
      })
    ).status(),
  ).toBe(200)
  const oldSettings = await (await page.request.get('/api/auth/email')).json()
  const before = await (await page.request.get('/api/auth/security/events')).json()
  expect(
    before.items.filter((item: { kind: string }) => item.kind === 'EMAIL_CHANGED'),
  ).toHaveLength(0)
  await page.goto('/security')
  const panel = page.getByRole('region', { name: '找回邮箱', exact: true })
  await expect(panel).toContainText('验证完成前仍保留原来的找回邮箱')
  await panel.getByRole('button', { name: '管理找回邮箱', exact: true }).click()
  await panel.getByLabel('绑定新的邮箱', { exact: true }).fill(replacement)
  await panel.getByLabel('确认当前密码以管理邮箱', { exact: true }).fill(password)
  const sent = page.waitForResponse(
    (response) => response.url().endsWith('/api/auth/email/code') && response.status() === 200,
  )
  await panel.getByRole('button', { name: '发送绑定验证码', exact: true }).click()
  const nextChallenge = await (await sent).json()
  const code = await mailboxCode(page.request, replacement)
  await panel
    .getByLabel('邮箱验证码', { exact: true })
    .fill(code === '000000' ? '111111' : '000000')
  await panel.getByRole('button', { name: '验证并绑定邮箱', exact: true }).click()
  await expect(panel.getByRole('alert')).toBeVisible()
  expect(await (await page.request.get('/api/auth/email')).json()).toEqual(oldSettings)
  const during = await (await page.request.get('/api/auth/security/events')).json()
  expect(
    during.items.filter((item: { kind: string }) => item.kind === 'EMAIL_CHANGED'),
  ).toHaveLength(0)
  await panel.getByLabel('邮箱验证码', { exact: true }).fill(code)
  await panel.getByRole('button', { name: '验证并绑定邮箱', exact: true }).click()
  await expect(panel.getByRole('status')).toContainText('邮箱已验证')
  await expect(
    page
      .getByRole('region', { name: '近期安全操作记录', exact: true })
      .getByRole('heading', { name: '找回邮箱已更换' }),
  ).toBeVisible()
  const current = await (await page.request.get('/api/auth/email')).json()
  expect(current.bound).toBe(true)
  expect(current.emailHint).not.toBe(oldSettings.emailHint)
  const audit = JSON.stringify(await (await page.request.get('/api/auth/security/events')).json())
  for (const secret of [
    password,
    code,
    originalCode,
    original,
    replacement,
    nextChallenge.challengeId,
  ])
    expect(audit).not.toContain(secret)
  expect(
    (
      await write(page.request, 'post', '/api/auth/email/verify', {
        challengeId: nextChallenge.challengeId,
        code,
        currentPassword: password,
      })
    ).status(),
  ).toBe(400)
})
