import { chromium } from '../frontend/node_modules/playwright/index.mjs'
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

// 使用本地浏览器把品牌矢量同步到 PWA 与小程序，不下载素材或引入新的运行依赖。
const root = resolve(import.meta.dirname, '..')
const svg = await readFile(resolve(root, 'frontend/public/brand-mark.svg'), 'utf8')
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined), headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 })
  for (const [path, size, kind] of [
    ['frontend/public/icons/icon-192.png', 192, 'normal'],
    ['frontend/public/icons/icon-512.png', 512, 'normal'],
    ['frontend/public/icons/apple-touch-icon.png', 180, 'apple'],
    ['frontend/public/icons/maskable-512.png', 512, 'maskable'],
    ['miniprogram/assets/brand-mark.png', 96, 'normal'],
  ]) {
    let drawing = svg
    if (kind === 'maskable') drawing = svg.replace(/<rect[^>]+\/>/, '<rect width="48" height="48" fill="#a94834"/><g transform="translate(8.4 8.4) scale(.65)">').replace('</svg>', '</g></svg>')
    if (kind === 'apple') drawing = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#f9f7f2"/><g transform="translate(4.8 4.8) scale(.8)">' + svg.replace(/<svg[^>]*>/, '').replace('</svg>', '') + '</g></svg>'
    await page.setViewportSize({ width: size, height: size })
    await page.setContent('<style>html,body{margin:0;background:transparent}svg{display:block;width:100vw;height:100vh}</style>' + drawing)
    await mkdir(resolve(root, path, '..'), { recursive: true })
    await page.screenshot({ path: resolve(root, path), omitBackground: true })
    console.log(path + ' ' + size + 'px')
  }
} finally { await browser.close() }
