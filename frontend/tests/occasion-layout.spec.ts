import { selectOption } from './helpers/select-option'
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'

async function write(request: APIRequestContext, path: string, data: unknown) {
  const csrf = await (await request.get('/api/auth/csrf')).json()
  const response = await request.post(path, { data, headers: { [csrf.headerName]: csrf.token } })
  await expect(response).toBeOK()
  return response.json()
}
async function fits(page: Page, root: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(await root.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  const overflowing = await root
    .locator('button, input, select, textarea')
    .evaluateAll((elements) =>
      elements
        .filter((el) => {
          const rect = el.getBoundingClientRect()
          return (
            rect.width &&
            (rect.left < -1 || rect.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 2)
          )
        })
        .map((el) => ({ text: el.textContent?.slice(0, 60), tag: el.tagName })),
    )
  expect(overflowing).toEqual([])
}
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:5174')
  expect((await (await page.request.get('/api/auth/config')).json()).demo).toBe(true)
  await write(page.request, '/api/auth/login', { username: 'demo', password: 'Between2026!' })
})
test('活动月份、长内容、截止状态与宽窄屏报名提醒分区', async ({ page }, testInfo) => {
  const group = await write(page.request, '/api/circles', {
    name: '排版验收的约定',
    description: '',
    coverKey: 'forest',
  })
  const titles = ['沿着河边散散步，再一起吃一顿久违的晚饭', '下个月，一起去看山间的日出']
  for (const [index, title] of titles.entries())
    await write(page.request, `/api/circles/${group.id}/activities`, {
      title,
      description: '带上最近想说的话，见面再慢慢聊。'.repeat(8),
      location: '河边小馆·靠窗的长桌与临河步道集合点'.repeat(3),
      startsAt: `2027-0${index + 1}-10T18:00:00+08:00`,
      endsAt: `2027-0${index + 1}-10T20:00:00+08:00`,
      registrationDeadline: '2020-01-01T00:00:00+08:00',
      requestKey: randomUUID(),
    })
  await page.goto(`/circles/${group.id}?tab=activities`)
  const list = page.locator('.circle-activities')
  await expect(list.locator('.activity-month-heading')).toHaveText(['2027 年 1 月', '2027 年 2 月'])
  await expect(list.getByText('报名已截止', { exact: true })).toHaveCount(2)
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 960 })
    await fits(page, list)
  }
  await list.getByRole('button', { name: titles[0], exact: true }).click()
  const detail = page.getByRole('dialog', { name: '这次见面', exact: true })
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 960 })
    await fits(page, detail)
    const response = await detail.locator('.activity-my-response').boundingBox()
    const reminder = await detail.locator('.occasion-reminder').boundingBox()
    expect(response).not.toBeNull()
    expect(reminder).not.toBeNull()
    if (width > 740) expect(reminder!.x).toBeGreaterThan(response!.x + response!.width)
    else expect(reminder!.y).toBeGreaterThan(response!.y)
  }
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
  await detail.screenshot({ path: testInfo.outputPath('activity-detail-320.png') })
})
test('纪念日最近日期、倒计时、分栏、手机提醒与键盘返回', async ({ page }, testInfo) => {
  const group = await write(page.request, '/api/circles', {
    name: '记得每一个我们',
    description: '',
    coverKey: 'forest',
  })
  const title = '第一次一起去海边，看日落与晚归的船'
  for (const [index, text] of [title, '认识的那一天', '一起出发的夏天'].entries())
    await write(page.request, `/api/circles/${group.id}/anniversaries`, {
      title: text,
      description: '海风、日落，还有我们。'.repeat(6),
      occurredOn: ['2020-05-01', '2018-11-26', '2022-07-09'][index],
      requestKey: randomUUID(),
    })
  await page.goto(`/circles/${group.id}?tab=anniversaries`)
  const list = page.locator('.circle-anniversaries')
  await expect(list.locator('.anniversary-card')).toHaveCount(3)
  await expect(list.locator('.anniversary-card-next')).toHaveCount(1)
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 960 })
    await fits(page, list)
  }
  await list.getByRole('button', { name: title, exact: true }).click()
  const detail = page.getByRole('dialog', { name: '这个纪念日', exact: true })
  await expect(detail.getByRole('heading', { name: title, exact: true })).toBeVisible()
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 960 })
    await fits(page, detail)
    const history = await detail.locator('.anniversary-memories').boundingBox()
    const reminder = await detail.locator('.occasion-reminder').boundingBox()
    if (width > 740) expect(reminder!.x).toBeGreaterThan(history!.x + history!.width)
    else expect(history!.y).toBeGreaterThan(reminder!.y + reminder!.height)
  }
  await detail.getByRole('checkbox', { name: '接收这项提醒', exact: true }).check()
  await expect(detail.getByRole('region', { name: '我的提醒设置' })).toHaveAttribute('aria-busy', 'false')
  await selectOption(detail.getByLabel('提前多久提醒', { exact: true }), '10080')
  await expect(detail.getByRole('region', { name: '我的提醒设置' })).toHaveAttribute('aria-busy', 'false')
  await expect(detail.locator('.occasion-feedback')).toHaveText('个人提醒已保存')
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([])
  await detail.screenshot({ path: testInfo.outputPath('anniversary-detail-320.png') })
  await page.keyboard.press('Escape')
  await expect(detail).not.toBeVisible()
  await expect(list.getByRole('button', { name: title, exact: true })).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 960 })
  await list.screenshot({ path: testInfo.outputPath('anniversary-list-desktop.png') })
})
