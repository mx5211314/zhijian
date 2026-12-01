import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /accessibility(?:-dismiss)?[.]spec[.]ts/,
  outputDir: '../runtime/accessibility-20261127/browser-results',
  timeout: 60000,
  expect: { timeout: 12000 },
  workers: 1,
  reporter: [['list'], ['json', { outputFile: '../runtime/accessibility-20261127/browser-report.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:5198',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    // 等到演示数据与启动任务完成，避免仅 HTTP 端口已监听时抢先登录。
    { command: 'node ../scripts/run-accessibility-e2e.mjs', url: 'http://127.0.0.1:18118/api/health/ready', reuseExistingServer: false, timeout: 120000 },
    {
      command: 'npm run dev -- --port 5198', url: 'http://127.0.0.1:5198', reuseExistingServer: false, timeout: 60000,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18118', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-accessibility' },
    },
  ],
})
