import { selectOption } from './helpers/select-option'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'

// 合成事件覆盖双指、取消和滚动边界；CDP 触摸流额外验证浏览器原生事件链。
async function swipe(
  target: Locator,
  dx = 0,
  dy = 125,
  options: { cancel?: boolean; multi?: boolean } = {},
) {
  await target.evaluate(
    (element, { dx, dy, options }) => {
      const rect = element.getBoundingClientRect()
      const x = rect.left + Math.min(rect.width / 2, 100),
        y = rect.top + 25
      const touch = (x: number, y: number, identifier = 1) =>
        new Touch({ identifier, target: element, clientX: x, clientY: y })
      const send = (type: string, touches: Touch[], changedTouches: Touch[]) =>
        element.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches,
            targetTouches: touches,
            changedTouches,
          }),
        )
      const initial = [touch(x, y)]
      if (options.multi) initial.push(touch(x + 25, y, 2))
      send('touchstart', initial, initial)
      const moved = [touch(x + dx, y + dy)]
      if (options.multi) moved.push(touch(x + dx + 25, y + dy, 2))
      send('touchmove', moved, moved)
      send(options.cancel ? 'touchcancel' : 'touchend', [], moved)
    },
    { dx, dy, options },
  )
}
async function nativeSwipe(page: Page, target: Locator, dx = 0, dy = 130) {
  const box = (await target.boundingBox())!
  const x = box.x + Math.min(box.width * 0.65, 200),
    y = box.y + 25
  const cdp = await page.context().newCDPSession(page)
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let step = 1; step <= 10; step++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + (dx * step) / 10, y: y + (dy * step) / 10 }],
      })
      await page.waitForTimeout(18)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } finally {
    await cdp.detach()
  }
}
async function harness(page: Page) {
  await page.goto('/tests/fixtures/touch-harness.html')
  await expect(page.locator('#pull-area')).toBeVisible()
}

test('下拉只在起点位于顶部时生效，短滑/双指/取消/输入/嵌套列表不触发', async ({ page }) => {
  await harness(page)
  const area = page.locator('#pull-area'),
    calls = page.locator('#calls')
  await swipe(area, 0, 30)
  await swipe(area, 0, -130)
  await swipe(area, 130, 0)
  await swipe(area, 0, 130, { multi: true })
  await swipe(area, 0, 130, { cancel: true })
  await swipe(page.locator('#pull-input'))
  await page.locator('#nested').evaluate((el) => {
    el.scrollTop = 50
  })
  await swipe(page.locator('#nested-content'))
  await expect(calls).toHaveText('0')
  await page.evaluate(() => window.scrollTo(0, 200))
  await swipe(area)
  await expect(calls).toHaveText('0')
  await area.evaluate((el) => {
    const t = new Touch({ identifier: 1, target: el, clientX: 80, clientY: 50 })
    el.dispatchEvent(
      new TouchEvent('touchstart', {
        bubbles: true,
        cancelable: true,
        touches: [t],
        changedTouches: [t],
      }),
    )
    window.scrollTo(0, 0)
    const end = new Touch({ identifier: 1, target: el, clientX: 80, clientY: 200 })
    el.dispatchEvent(
      new TouchEvent('touchmove', {
        bubbles: true,
        cancelable: true,
        touches: [end],
        changedTouches: [end],
      }),
    )
    el.dispatchEvent(
      new TouchEvent('touchend', {
        bubbles: true,
        cancelable: true,
        touches: [],
        changedTouches: [end],
      }),
    )
  })
  await expect(calls).toHaveText('0')
  await nativeSwipe(page, area)
  await expect(calls).toHaveText('1')
  await swipe(area)
  await expect(calls).toHaveText('1')
  await expect(page.getByText('正在刷新…', { exact: true })).toHaveCount(0)
  await page.locator('#fail').check()
  await swipe(area)
  await expect(calls).toHaveText('2')
  await expect(page.getByText('刷新失败，请下拉重试', { exact: true })).toBeVisible()
  await page.locator('#fail').uncheck()
  await swipe(area)
  await expect(calls).toHaveText('3')
  await expect(page.getByText('刷新失败，请下拉重试', { exact: true })).toHaveCount(0)
})

test('弹窗下滑关闭并恢复焦点，短滑、上滑、输入、滚动及提交中不关闭', async ({ page }) => {
  await harness(page)
  const opener = page.locator('#open'),
    dialog = page.getByRole('dialog', { name: '触摸测试弹窗' })
  await opener.click()
  const heading = dialog.locator('h2')
  await swipe(heading, 0, 35)
  await swipe(heading, 0, -130)
  await swipe(heading, 0, 130, { multi: true })
  await swipe(heading, 0, 130, { cancel: true })
  await swipe(dialog.locator('#modal-input'))
  await expect(dialog).toBeVisible()
  await dialog.evaluate((el) => {
    el.scrollTop = 0
  })
  await dialog.locator('#modal-nested').evaluate((el) => {
    el.scrollTop = 40
  })
  await swipe(dialog.locator('#modal-nested-copy'))
  await expect(dialog).toBeVisible()
  await dialog.evaluate((el) => {
    el.scrollTop = 0
  })
  await nativeSwipe(page, heading)
  await expect(dialog).not.toBeVisible()
  await expect(opener).toBeFocused()
  await page.locator('#busy').check()
  await opener.click()
  await swipe(heading)
  await expect(dialog).toBeVisible()
  await page.evaluate(() => (document.getElementById('busy') as HTMLInputElement).click())
  await swipe(heading)
  await expect(dialog).not.toBeVisible()
  await page.locator('#long').check()
  await opener.click()
  await dialog.evaluate((el) => {
    el.scrollTop = 150
  })
  await swipe(dialog.locator('#modal-copy'))
  await expect(dialog).toBeVisible()
  await dialog.evaluate((el) => {
    el.scrollTop = 0
  })
  await swipe(heading)
  await expect(dialog).not.toBeVisible()
})

test('照片原生左右滑动、首尾边界与人物标记兼容，纵滑不切换', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.mobile-nav')).toBeVisible()
  const csrf = await (await page.request.get('/api/auth/csrf')).json()
  const headers = { [csrf.headerName]: csrf.token }
  const mediaIds: string[] = []
  for (const file of ['coast.jpg', 'mountain.jpg']) {
    const response = await page.request.post('/api/media', {
      headers,
      multipart: {
        file: {
          name: file,
          mimeType: 'image/jpeg',
          buffer: await readFile(resolve('public/images', file)),
        },
      },
    })
    await expect(response).toBeOK()
    mediaIds.push((await response.json()).id)
  }
  const circle = await page.request.post('/api/circles', {
    headers,
    data: { name: '触摸照片测试', description: '', coverKey: 'coast' },
  })
  await expect(circle).toBeOK()
  const circleId = (await circle.json()).id
  const response = await page.request.post('/api/posts', {
    headers,
    data: {
      kind: 'NOTE',
      visibility: 'CIRCLE',
      circleId,
      title: '触摸翻图回归',
      body: '触摸测试',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds,
    },
  })
  await expect(response).toBeOK()
  const postId = (await response.json()).id
  await page.reload()
  await page.locator('[data-post-id="' + postId + '"]').getByRole('button', { name: '查看触摸翻图回归的第1张照片', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '照片大图', exact: true }),
    stage = dialog.locator('.photo-viewer-stage')
  await expect(dialog.getByText('1 / 2', { exact: true })).toBeVisible()
  await expect(stage.locator('img')).toBeVisible()
  await nativeSwipe(page, stage, -120, 3)
  await expect(dialog.getByText('2 / 2', { exact: true })).toBeVisible()
  await swipe(stage, -120, 0)
  await expect(dialog.getByText('2 / 2', { exact: true })).toBeVisible()
  await swipe(stage, 120, 0)
  await expect(dialog.getByText('1 / 2', { exact: true })).toBeVisible()
  await swipe(stage, 120, 0)
  await swipe(stage, 0, 140)
  await swipe(stage, -25, 0)
  await swipe(stage, -130, 0, { multi: true })
  await swipe(stage, -130, 0, { cancel: true })
  await expect(dialog.getByText('1 / 2', { exact: true })).toBeVisible()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '标记人物', exact: true }).click()
  await swipe(stage, -130, 0)
  await expect(dialog.getByText('1 / 2', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '取消标记', exact: true }).click()
  await dialog.evaluate((el) => {
    el.scrollTop = 0
  })
  await swipe(dialog.locator('h2'))
  await expect(dialog).not.toBeVisible()
})

test('主要列表刷新沿用当前筛选，不重复提交；请求失败后允许重试', async ({ page }) => {
  let calls = 0,
    fail = false
  await page.route('**/api/posts?**', async (route) => {
    calls++
    if (fail) await route.fulfill({ status: 503, json: { message: '触摸刷新测试失败' } })
    else await route.continue()
  })
  for (const path of ['/', '/memories', '/saved', '/profile']) {
    await page.goto(path)
    await expect(page.locator('.pull-to-refresh').first()).toBeVisible()
    await expect(page.locator('[aria-busy=true]')).toHaveCount(0)
    await page.evaluate(() => window.scrollTo(0, 0))
    const before = calls
    await swipe(page.locator('.pull-to-refresh').first())
    await expect.poll(() => calls).toBe(before + 1)
    await expect(page.locator('.pull-refresh-status.is-visible')).toHaveCount(0)
  }
  await page.goto('/?search=触摸')
  await expect(page.locator('[aria-busy=true]')).toHaveCount(0)
  fail = true
  let before = calls
  await swipe(page.locator('.pull-to-refresh').first())
  await expect.poll(() => calls).toBe(before + 1)
  await expect(
    page.getByRole('alert').filter({ hasText: '触摸刷新测试失败' }).first(),
  ).toBeVisible()
  fail = false
  before = calls
  await swipe(page.locator('.pull-to-refresh').first())
  await expect.poll(() => calls).toBe(before + 1)
  await expect(page.getByRole('alert').filter({ hasText: '触摸刷新测试失败' })).toHaveCount(0)
})

test('圈子目录、圈内记录和相册分别刷新当前列表，相册筛选保持不变', async ({ page }) => {
  await page.goto('/circles')
  await expect(page.locator('.circle-grid .circle-card').first()).toBeVisible()
  const circleHref = await page.locator('.circle-grid .circle-card').first().getAttribute('href')
  const requests: string[] = []
  page.on('request', request => {
    if (request.method() === 'GET' && /\/api\/(?:circles\/page|posts\?|circles\/\d+\/photos)/.test(request.url()))
      requests.push(request.url())
  })
  const directory = requests.length
  await swipe(page.locator('.pull-to-refresh').first())
  await expect.poll(() => requests.length).toBeGreaterThan(directory)
  expect(new URL(requests.at(-1)!).pathname).toBe('/api/circles/page')
  await page.goto(circleHref!)
  await expect(page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true })).toBeVisible()
  await expect(page.locator('.pull-refresh-status.is-visible')).toHaveCount(0)
  const records = requests.filter(url => new URL(url).pathname === '/api/posts').length
  await page.evaluate(() => window.scrollTo(0, 0))
  await swipe(page.locator('.pull-to-refresh').first())
  await expect.poll(() => requests.filter(url => new URL(url).pathname === '/api/posts').length).toBe(records + 1)
  await page.getByRole('group', { name: '圈子主要内容' }).getByRole('button', { name: '照片', exact: true }).click()
  const album = page.locator('.pull-to-refresh').filter({ has: page.locator('.circle-album') }).last()
  await expect(page.getByLabel('相册时间范围')).toBeVisible()
  await selectOption(page.getByLabel('相册时间范围'), 'undated')
  await expect.poll(() => requests.filter(url => new URL(url).pathname.endsWith('/photos') && new URL(url).searchParams.get('month') === 'undated').length).toBeGreaterThan(0)
  await expect(page.locator('.circle-album [role=status]')).toHaveCount(0)
  await page.evaluate(() => window.scrollTo(0, 0))
  const photos = requests.filter(url => new URL(url).pathname.endsWith('/photos')).length
  await swipe(album.locator('h2'))
  await expect.poll(() => requests.filter(url => new URL(url).pathname.endsWith('/photos')).length).toBe(photos + 1)
  expect(new URL(requests.at(-1)!).searchParams.get('month')).toBe('undated')
  await expect(page.getByLabel('相册时间范围')).toContainText('日期待补')
})

test('320/390/430px 及大字模式主要点击区不少于44px，导航增高不遮住末尾操作', async ({
  page,
}, info) => {
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await expect(page.locator('.mobile-nav')).toBeVisible()
    for (const large of [false, true]) {
      await page.evaluate(
        (large) => document.documentElement.toggleAttribute('data-accessibility-large-text', large),
        large,
      )
      await expect
        .poll(() =>
          page.evaluate(() => {
            const nav = document.querySelector('.mobile-nav')!
            return Math.abs(
              nav.getBoundingClientRect().height -
                parseFloat(
                  getComputedStyle(document.documentElement).getPropertyValue(
                    '--mobile-nav-height',
                  ),
                ),
            )
          }),
        )
        .toBeLessThan(1)
      const small = await page
        .locator(
          'button:visible, .mobile-nav a, .topbar a:visible, a.button:visible, summary:visible',
        )
        .evaluateAll((elements) =>
          elements
            .filter((el) => {
              const box = el.getBoundingClientRect()
              return box.width < 43.9 || box.height < 43.9
            })
            .map((el) => ({
              text: el.textContent?.trim().slice(0, 25),
              label: el.getAttribute('aria-label'),
              width: el.getBoundingClientRect().width,
              height: el.getBoundingClientRect().height,
            })),
        )
      expect(small).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true)
      await page.locator('.main-column').evaluate((el) => {
        el.querySelector('#touch-bottom-action')?.remove()
        const button = document.createElement('button')
        button.id = 'touch-bottom-action'
        button.className = 'button'
        button.textContent = '列表末尾操作'
        el.append(button)
      })
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      const button = (await page.locator('#touch-bottom-action').boundingBox())!,
        nav = (await page.locator('.mobile-nav').boundingBox())!
      expect(button.y + button.height).toBeLessThanOrEqual(nav.y - 16)
      await page.locator('#touch-bottom-action').evaluate((el) => el.remove())
    }
  }
  await page.locator('.mobile-nav').evaluate(el => { (el as HTMLElement).style.paddingBottom = '43px' })
  await expect.poll(() => page.evaluate(() => {
    const nav = document.querySelector('.mobile-nav')!.getBoundingClientRect()
    const padding = parseFloat(getComputedStyle(document.querySelector('.content-layout')!).paddingBottom)
    return padding - nav.height
  })).toBeGreaterThanOrEqual(23)
  await page.locator('.mobile-nav').evaluate(el => { (el as HTMLElement).style.removeProperty('padding-bottom') })
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-accessibility-large-text')
    window.scrollTo(0, 0)
  })
  await page.screenshot({ path: info.outputPath('touch-mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 900, height: 1000 })
  await page.goto('/circles')
  await expect(page.getByRole('button', { name: '新建圈子', exact: true })).toBeVisible()
  const box = (await page.getByRole('button', { name: '新建圈子', exact: true }).boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(44)
  expect(box.width).toBeGreaterThanOrEqual(44)
})
