import { test, expect, type APIRequestContext, type BrowserContext } from '@playwright/test'
import { createHmac } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'

const password = 'AdvancedSafe2026!'
async function write(
  request: APIRequestContext,
  method: 'post' | 'delete',
  path: string,
  data: unknown = {},
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request[method](path, { headers: { [csrf.headerName]: csrf.token }, data })
}
async function register(context: BrowserContext) {
  const username = 'advanced_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
  const response = await write(context.request, 'post', '/api/auth/register', {
    username,
    password,
    confirmPassword: password,
    displayName: '高级安全测试',
  })
  expect(response.status()).toBe(200)
  return username
}
function totp(secret: string, step = Math.floor(Date.now() / 30000)) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const values: number[] = []
  let bits = 0,
    buffer = 0
  for (const char of secret) {
    buffer = (buffer << 5) | alphabet.indexOf(char)
    bits += 5
    if (bits >= 8) {
      bits -= 8
      values.push((buffer >> bits) & 255)
    }
  }
  const counter = Buffer.alloc(8)
  counter.writeBigInt64BE(BigInt(step))
  const digest = createHmac('sha1', Buffer.from(values)).update(counter).digest(),
    offset = digest[digest.length - 1]! & 15
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).toString().padStart(6, '0')
}

test('Passkey 真实注册、用户验证登录、签名来源保护与移除', async ({ browser }) => {
  // 本地 RP ID 为 localhost；不能用 127.0.0.1 的浏览器来源测试 WebAuthn。
  const context = await browser.newContext({ baseURL: 'http://localhost:5174' })
  const page = await context.newPage()
  try {
    await register(context)
    const cdp = await context.newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })
    await page.goto('/security')
    const panel = page.getByRole('region', { name: '高级登录保护', exact: true })
    await panel.getByLabel('确认当前密码以管理高级安全', { exact: true }).fill(password)
    await panel.getByLabel('Passkey 名称', { exact: true }).fill('测试设备 Passkey')
    await panel.getByRole('button', { name: '添加 Passkey', exact: true }).click()
    await expect(panel.getByRole('status')).toContainText('Passkey 已添加')
    let credentials = (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials
    expect(credentials).toHaveLength(1)
    expect((await context.request.get('/api/auth/advanced-security')).status()).toBe(200)
    const stored = await (await context.request.get('/api/auth/advanced-security')).json()
    expect(stored.passkeys).toHaveLength(1)
    const tampered = await write(context.request, 'post', '/api/auth/passkeys/login/finish', {
      credential: {},
    })
    expect(tampered.status()).toBe(400)
    await write(context.request, 'post', '/api/auth/logout')
    await page.goto('/login')
    await page.getByRole('button', { name: '使用 Passkey / 生物识别登录', exact: true }).click()
    await expect(page).not.toHaveURL(/\/login/)
    expect((await context.request.get('/api/auth/me')).status()).toBe(200)
    await page.goto('/security')
    await panel.getByLabel('确认当前密码以管理高级安全', { exact: true }).fill(password)
    await panel.getByRole('button', { name: '移除 Passkey 测试设备 Passkey', exact: true }).click()
    await page
      .getByRole('alertdialog', { name: '移除 Passkey？' })
      .getByRole('button', { name: '移除 Passkey', exact: true })
      .click()
    await expect(panel.getByRole('status')).toContainText('Passkey 已移除')
    await write(context.request, 'post', '/api/auth/logout')
    await page.goto('/login')
    await page.getByRole('button', { name: '使用 Passkey / 生物识别登录', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText(/无效|移除/)
    expect((await context.request.get('/api/auth/me')).status()).toBe(401)
    credentials = (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials
    expect(credentials).toHaveLength(1)
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId })
  } finally {
    await context.close()
  }
})

test('验证器设置、第二步登录、信任设备及撤销', async ({ page, context, browser, baseURL }) => {
  const username = await register(context)
  const other = await browser.newContext({ baseURL })
  try {
    expect(
      (await write(other.request, 'post', '/api/auth/login', { username, password })).status(),
    ).toBe(200)
    await page.goto('/security')
    const panel = page.getByRole('region', { name: '高级登录保护', exact: true })
    await panel.getByLabel('确认当前密码以管理高级安全', { exact: true }).fill(password)
    await panel.getByRole('button', { name: '设置验证器', exact: true }).click()
    const secret = await panel.getByLabel('验证器配置密钥', { exact: true }).inputValue()
    expect(secret).toMatch(/^[A-Z2-7]{32}$/)
    const enableStep = Math.floor(Date.now() / 30000)
    await panel
      .getByLabel('输入验证码以开启双因素验证', { exact: true })
      .fill(totp(secret, enableStep))
    await panel.getByRole('button', { name: '确认开启双因素验证', exact: true }).click()
    await expect(panel.getByRole('status')).toContainText('双因素验证已开启')
    expect((await other.request.get('/api/auth/me')).status()).toBe(401)
    await write(context.request, 'post', '/api/auth/logout')
    await page.goto('/login')
    await page.getByLabel('账号', { exact: true }).fill(username)
    await page.getByLabel('密码', { exact: true }).fill(password)
    await page.getByRole('button', { name: '走进我们的空间', exact: true }).click()
    await expect(page.getByLabel('登录验证码', { exact: true })).toBeVisible()
    expect((await context.request.get('/api/auth/me')).status()).toBe(401)
    // 使用下一时间步，覆盖允许的时钟偏移并避免重复消费绑定时验证码。
    await page.getByLabel('登录验证码', { exact: true }).fill(totp(secret, enableStep + 1))
    await page.getByRole('checkbox', { name: /信任此设备/ }).check()
    await page.getByRole('button', { name: '验证并登录', exact: true }).click()
    await expect(page).not.toHaveURL(/\/login/)
    const cookies = await context.cookies()
    expect(cookies.find((c) => c.name === 'BETWEEN_TRUST')).toMatchObject({
      httpOnly: true,
      sameSite: 'Lax',
    })
    await write(context.request, 'post', '/api/auth/logout')
    expect(
      (await write(context.request, 'post', '/api/auth/login', { username, password })).status(),
    ).toBe(200)
    await page.goto('/security')
    await expect(
      panel.getByRole('list', { name: '信任设备', exact: true }).getByRole('listitem'),
    ).toHaveCount(1)
    await panel.getByRole('button', { name: /^撤销信任 / }).click()
    await expect(panel.getByRole('status')).toContainText('已撤销信任')
    await write(context.request, 'post', '/api/auth/logout')
    const next = await write(context.request, 'post', '/api/auth/login', { username, password })
    expect(next.status()).toBe(401)
    expect((await next.json()).code).toBe('TWO_FACTOR_REQUIRED')
  } finally {
    await other.close()
  }
})

test('320、390、430 与 1440px 页面布局和可访问性', async ({ page, context }) => {
  await register(context)
  await page.goto('/security')
  const panel = page.getByRole('region', { name: '高级登录保护', exact: true })
  await expect(panel.getByRole('button', { name: '设置验证器', exact: true })).toBeVisible()
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const size = await page.evaluate(() => ({
      full: document.documentElement.scrollWidth,
      width: window.innerWidth,
    }))
    expect(size.full, width + 'px 页面横向溢出').toBeLessThanOrEqual(size.width)
    const buttons = await panel.getByRole('button').evaluateAll((elements) =>
      elements
        .map((el) => el.getBoundingClientRect())
        .filter((rect) => rect.width && rect.height)
        .map((rect) => rect.height),
    )
    expect(buttons.every((height) => height >= 40)).toBe(true)
  }
  const result = await new AxeBuilder({ page }).include('#advanced-security').analyze()
  expect(result.violations).toEqual([])
})
