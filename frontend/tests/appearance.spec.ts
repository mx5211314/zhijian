import { clickCircleManagement } from './helpers/circle-navigation'
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('自己的照片、封面焦点和主题可创建、修改并在刷新后保留', async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  await page.goto('/circles')
  await page.getByRole('button', { name: '新建圈子', exact: true }).click()
  const create = page.getByRole('dialog', { name: '建一个属于你们的圈子' })
  await create.getByLabel('圈子名字').fill('海边放映室')
  await create.getByLabel('这里会装下什么故事？').fill('收藏每次一起出发的日子。')
  await create.getByLabel('上传圈子封面照片').setInputFiles('public/images/coast.jpg')
  await expect(create.getByRole('button', { name: '换一张照片' })).toBeVisible()
  await create.getByRole('slider', { name: /调整封面显示位置/ }).fill('75')
  await create.getByRole('button', { name: '海盐日记主题' }).click()
  await expect(create.getByRole('button', { name: '海盐日记主题' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await create.screenshot({ path: testInfo.outputPath('custom-cover-desktop.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await create.screenshot({ path: testInfo.outputPath('custom-cover-mobile.png') })
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(audit.violations).toEqual([])
  await create.getByRole('button', { name: '创建圈子', exact: true }).click()
  await expect(page).toHaveURL(/\/circles\/\d+$/)
  const url = page.url()
  const cover = page.getByRole('img', { name: '海边放映室封面', exact: true })
  await expect(cover).toHaveCSS('object-position', '50% 75%')
  const media = await cover.getAttribute('src')
  expect(media).toMatch(/^\/api\/media\/[0-9a-f-]+$/)
  const anonymous = await browser.newContext({ baseURL })
  try {
    expect((await anonymous.request.get(media!)).status()).toBe(401)
  } finally {
    await anonymous.close()
  }
  await page.reload()
  await expect(cover).toHaveAttribute('src', media!)
  await expect(cover).toHaveCSS('object-position', '50% 75%')
  await clickCircleManagement(page, '编辑圈子')
  const edit = page.getByRole('dialog', { name: '编辑圈子资料' })
  await edit.getByRole('button', { name: '暮色漫谈主题' }).click()
  await edit.getByRole('slider', { name: /调整封面显示位置/ }).fill('25')
  await edit.getByRole('button', { name: '保存修改' }).click()
  await expect(edit).not.toBeVisible()
  await expect(cover).toHaveCSS('object-position', '50% 25%')
  await page.goto('/circles')
  const card = page
    .getByRole('link')
    .filter({ has: page.getByRole('heading', { name: '海边放映室', exact: true }) })
  await expect(card.getByRole('img', { name: '海边放映室的封面' })).toHaveAttribute('src', media!)
  await page.goto(url)
  await clickCircleManagement(page, '编辑圈子')
  await edit.getByRole('button', { name: '恢复默认风景' }).click()
  await edit.getByRole('button', { name: '保存修改' }).click()
  await expect(edit).not.toBeVisible()
  await expect(cover).toHaveAttribute('src', '/images/mountain.jpg')
  expect((await page.request.get(media!)).status()).toBe(404)
})
