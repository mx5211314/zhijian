import { test, expect, type APIRequestContext } from '@playwright/test'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'

async function write(
  request: APIRequestContext,
  method: 'POST' | 'PUT',
  path: string,
  data: unknown,
) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  return request.fetch('/api' + path, { method, data, headers: { [csrf.headerName]: csrf.token } })
}
async function login(request: APIRequestContext, username: string) {
  const response = await write(request, 'POST', '/auth/login', {
    username,
    password: 'Between2026!',
  })
  expect(response.ok()).toBeTruthy()
}

test('密封投稿、双账号审阅、预览确认和独立共同补充', async ({ page, browser, baseURL }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await login(page.request, 'demo')
  await page.goto('/circles/1')
  await page.locator('.circle-tools-menu > summary').click()
  await page.getByRole('link', { name: '回忆征集', exact: true }).click()
  await page.getByRole('button', { name: '发起征集', exact: true }).click()
  const form = page.getByRole('dialog', { name: '发起回忆征集' })
  const title = '一起记住的夏天 ' + Date.now()
  await form.getByLabel('征集标题', { exact: true }).fill(title)
  await form.getByLabel('统一问题', { exact: true }).fill('你还记得那天最温柔的一刻吗？')
  await form.getByRole('button', { name: '创建征集', exact: true }).click()
  await expect(form).not.toBeVisible()
  await expect(page).toHaveURL(
    (url) =>
      url.pathname.split('/').at(-2) === 'memory-calls' &&
      Number(url.pathname.split('/').at(-1)) > 0,
  )
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  const url = new URL(page.url()).pathname
  const friend = await browser.newContext({ baseURL })
  const reader = await browser.newContext({ baseURL })
  try {
    await login(friend.request, 'xiaolin')
    await login(reader.request, 'ayu')
    const answerPage = await friend.newPage()
    await answerPage.goto(url)
    await answerPage
      .getByLabel('你的回答', { exact: true })
      .fill('我记得大家在海边，把最后一块蛋糕留给了我。')
    await answerPage
      .getByLabel('添加照片（最多 3 张）')
      .setInputFiles(resolve('public/images/coast.jpg'))
    await expect(answerPage.getByAltText('投稿照片', { exact: true })).toBeVisible()
    await answerPage.getByRole('button', { name: '保存我的回答', exact: true }).click()
    await expect(
      answerPage.getByText('你的回答已保存，可以在截止前修改。', { exact: true }),
    ).toBeVisible()
    await answerPage.reload()
    await expect(answerPage.getByLabel('你的回答', { exact: true })).toHaveValue(
      '我记得大家在海边，把最后一块蛋糕留给了我。',
    )
    const photo = await answerPage.getByAltText('投稿照片', { exact: true }).getAttribute('src')
    expect((await page.request.get(photo!)).status()).toBe(404)
    expect((await reader.request.get(photo!)).status()).toBe(404)
    expect((await friend.request.get(photo!)).status()).toBe(200)
    await page.getByRole('button', { name: '刷新', exact: true }).click()
    await expect(
      page.getByText('我记得大家在海边，把最后一块蛋糕留给了我。', { exact: true }),
    ).not.toBeVisible()
    await expect(page.getByRole('button', { name: '编辑征集', exact: true })).not.toBeVisible()
    await page.getByRole('button', { name: '提前结束征集', exact: true }).click()
    await page
      .getByRole('dialog', { name: '提前结束征集' })
      .getByRole('button', { name: '确认结束，开始审阅' })
      .click()
    await expect(
      page.getByText('我记得大家在海边，把最后一块蛋糕留给了我。', { exact: true }),
    ).toBeVisible()
    expect((await page.request.get(photo!)).status()).toBe(200)
    expect((await reader.request.get(photo!)).status()).toBe(404)
    await page.getByLabel('收录这份回答', { exact: true }).check()
    await page.getByRole('button', { name: '预览入选内容（1）', exact: true }).click()
    const preview = page.getByRole('dialog', { name: '预览共同记录' })
    await expect(
      preview.getByRole('button', { name: '确认揭晓并整理', exact: true }),
    ).toBeDisabled()
    await preview.getByRole('checkbox').check()
    await preview.getByRole('button', { name: '确认揭晓并整理', exact: true }).click()
    await expect(preview).not.toBeVisible()
    await expect(page.getByRole('button', { name: '阅读共同记录', exact: true })).toBeVisible()
    expect((await reader.request.get(photo!)).status()).toBe(200)
    const result = await (await page.request.get('/api' + url)).json()
    const post = await (await reader.request.get('/api/posts/' + result.call.resultPostId)).json()
    expect(post.contributions).toHaveLength(1)
    expect(post.contributions[0].author.displayName).toBe('小林')
    expect(post.contributions[0].images).toHaveLength(1)
    await page.getByRole('button', { name: '阅读共同记录', exact: true }).click()
    await expect(
      page
        .getByRole('dialog', { name: '把回忆，一起写完整' })
        .getByText('我记得大家在海边，把最后一块蛋糕留给了我。', { exact: true }),
    ).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await friend.close()
    await reader.close()
  }
})

test('即时征集可编辑、保存后共享，窄屏与可访问性检查', async ({ page, browser, baseURL }) => {
  await login(page.request, 'demo')
  const response = await write(page.request, 'POST', '/circles/1/memory-calls', {
    title: '一起收集周末片刻',
    prompt: '这个周末最想留下什么？',
    deadline: new Date(Date.now() + 86400000).toISOString(),
    revealMode: 'IMMEDIATE',
  })
  expect(response.ok()).toBeTruthy()
  const { call } = await response.json()
  const url = '/circles/1/memory-calls/' + call.id
  await page.goto(url)
  await page.getByRole('button', { name: '编辑征集', exact: true }).click()
  const form = page.getByRole('dialog', { name: '编辑回忆征集' })
  await form.getByLabel('统一问题', { exact: true }).fill('周末让你笑出来的事情是什么？')
  await form.getByRole('button', { name: '保存征集', exact: true }).click()
  await expect(form).not.toBeVisible()
  await expect(page.getByText('周末让你笑出来的事情是什么？', { exact: true })).toBeVisible()
  await page.getByLabel('你的回答', { exact: true }).fill('朋友带来了一只摇尾巴的小狗。')
  await page.getByRole('button', { name: '保存我的回答', exact: true }).click()
  await expect(page.getByText('你的回答已保存，可以在截止前修改。', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '编辑征集', exact: true })).not.toBeVisible()
  const friend = await browser.newContext({ baseURL })
  try {
    await login(friend.request, 'xiaolin')
    const result = await (await friend.request.get('/api' + url)).json()
    expect(result.submissions[0].body).toBe('朋友带来了一只摇尾巴的小狗。')
  } finally {
    await friend.close()
  }
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBeTruthy()
  }
  const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(a11y.violations).toEqual([])
})
