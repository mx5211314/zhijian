import { test, expect } from '@playwright/test'

test('删除进入回收站并恢复，历史对比和本人版本恢复可操作', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await page.locator('.quick-composer').getByRole('button', { name: '记一件小事' }).click()
  let composer = page.getByRole('dialog', { name: '记一件小事' })
  await composer.getByRole('button', { name: '共同记录', exact: true }).click()
  await composer.getByLabel('给这件事起个名字').fill('保护测试 · 旧标题')
  await composer.getByLabel('从你的视角开始，朋友可以接着补充').fill('保护测试的第一版正文。')
  await composer.getByRole('button', { name: '发布', exact: true }).click()
  const preflight = composer.getByRole('region', { name: '发布前检查', exact: true })
  await expect(preflight).toBeVisible()
  await expect(preflight.getByText('正在检查照片和未完成草稿…')).toHaveCount(0)
  for (const checkbox of await preflight.getByRole('checkbox').all()) await checkbox.check()
  await composer.getByRole('button', { name: '确认发布', exact: true }).click()
  await expect(composer).not.toBeVisible()
  let card = page.locator('[data-post-id]').filter({ hasText: '保护测试 · 旧标题' })
  await card.getByText('更多', { exact: true }).click()
  await card.getByRole('button', { name: '编辑记录', exact: true }).click()
  composer = page.getByRole('dialog', { name: /编辑这件小事|编辑共同回忆/ })
  await composer.getByLabel('给这件事起个名字').fill('保护测试 · 新标题')
  await composer.getByLabel('从你的视角开始，朋友可以接着补充').fill('保护测试的第二版正文。')
  await composer.getByRole('button', { name: '保存修改', exact: true }).click()
  const savePreflight = composer.getByRole('region', { name: '发布前检查', exact: true })
  await expect(savePreflight).toBeVisible()
  await expect(savePreflight.getByText('正在检查照片和未完成草稿…')).toHaveCount(0)
  for (const checkbox of await savePreflight.getByRole('checkbox').all()) await checkbox.check()
  await composer.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(composer).not.toBeVisible()
  await page.getByRole('button', { name: '保护测试 · 新标题', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await detail.getByLabel('记录详情更多操作', { exact: true }).click()
  await detail.getByRole('button', { name: '修改历史', exact: true }).click()
  const history = detail.getByRole('region', { name: '记录修改历史' })
  await expect(history.getByText('修改前', { exact: true })).toBeVisible()
  await expect(history.locator('.history-before')).toContainText('保护测试的第一版正文。')
  await expect(history.locator('.history-after').first()).toContainText('保护测试的第二版正文。')
  await page.screenshot({
    path: '../runtime/record-protection-desktop-history.png',
    fullPage: true,
  })
  await history.getByRole('button', { name: '恢复此版本', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', { name: '恢复这个文字版本？' })
  await confirmation.getByRole('button', { name: '恢复此版本', exact: true }).click()
  await expect(history.getByText('恢复历史版本', { exact: false }).first()).toBeVisible()
  await history.getByRole('button', { name: '返回记录', exact: true }).click()
  await expect(detail.getByText('保护测试的第一版正文。', { exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  card = page.locator('[data-post-id]').filter({ hasText: '保护测试 · 旧标题' })
  const more = card.locator('details.post-more-menu')
  if ((await more.getAttribute('open')) === null) await more.locator('summary').click()
  await card.getByRole('button', { name: '删除记录', exact: true }).click()
  const deletion = page.getByRole('alertdialog', { name: '删除这条记录？' })
  await expect(deletion).toContainText('30 天')
  await deletion.getByRole('button', { name: '删除记录', exact: true }).click()
  await expect(card).toHaveCount(0)
  await page.goto('/profile')
  await page.locator('.profile-shortcuts-details > summary').click()
  await page.getByRole('link', { name: /删除回收站/ }).click()
  const deleted = page.getByRole('listitem').filter({ hasText: '保护测试 · 旧标题' })
  await expect(deleted).toContainText('本人删除')
  await expect(deleted).toContainText('还可恢复 30 天')
  await deleted.getByRole('button', { name: '恢复记录', exact: true }).click()
  await page
    .getByRole('alertdialog', { name: '恢复这条记录？' })
    .getByRole('button', { name: '确认恢复' })
    .click()
  await expect(deleted).toHaveCount(0)
  await page.goto('/profile')
  await expect(
    page.locator('[data-post-id]').filter({ hasText: '保护测试 · 旧标题' }),
  ).toContainText('保护测试的第一版正文。')
  expect(errors).toEqual([])
})

test('手机回收站与历史对比不横向溢出，失败可重试', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(page.locator('.quick-composer').getByRole('button', { name: '记一件小事' })).toBeVisible()
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const headers = { [csrf.headerName]: csrf.token }
  const created = await page.request.post('/api/posts', {
    headers,
    data: {
      kind: 'MEMORY',
      visibility: 'SELF',
      title: '手机回收站测试',
      body: '手机上的一段文字。',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: [],
    },
  })
  await expect(created).toBeOK()
  const post = await created.json()
  await expect(
    await page.request.patch('/api/posts/' + post.id, {
      headers,
      data: {
        revision: post.revision,
        title: post.title,
        body: '手机修改后的文字。',
        timeLabel: '',
        location: '',
        linkUrl: '',
        mediaIds: [],
      },
    }),
  ).toBeOK()
  await page.goto('/profile')
  await page.getByRole('button', { name: '手机回收站测试', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '把回忆，一起写完整' })
  await detail.getByLabel('记录详情更多操作', { exact: true }).click()
  await detail.getByRole('button', { name: '修改历史', exact: true }).click()
  const history = detail.getByRole('region', { name: '记录修改历史' })
  const before = history.locator('.history-before')
  const after = history.locator('.history-after').first()
  await expect(before).toContainText('手机上的一段文字。')
  await expect(after).toContainText('手机修改后的文字。')
  const previousBox = await before.boundingBox()
  const currentBox = await after.boundingBox()
  expect(previousBox).not.toBeNull()
  expect(currentBox).not.toBeNull()
  expect(currentBox!.y).toBeGreaterThanOrEqual(previousBox!.y + previousBox!.height)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await detail.getByRole('button', { name: '关闭', exact: true }).click()
  expect((await page.request.delete('/api/posts/' + post.id, { headers })).ok()).toBeTruthy()
  let failing = true
  await page.route('**/api/record-protection/trash*', (route) =>
    failing
      ? route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ message: '回收站暂时无法读取' }),
        })
      : route.continue(),
  )
  await page.goto('/trash')
  await expect(page.getByRole('alert')).toContainText('回收站暂时无法读取')
  failing = false
  await page.getByRole('button', { name: '重新加载', exact: true }).click()
  await expect(page.getByText('手机回收站测试', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await page.screenshot({ path: '../runtime/record-protection-mobile-trash.png', fullPage: true })
})
