import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests', testMatch: /common-habits[.]spec[.]ts/, timeout: 90000,
  expect: { timeout: 12000 }, workers: 1, reporter: [['list']],
  outputDir: resolve('..', 'runtime', 'common-habits-20261127', 'browser-results'),
  use: {
    baseURL: 'http://127.0.0.1:5195', timezoneId: 'Asia/Shanghai', trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'common-habits-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-common-habits-e2e.mjs', url: 'http://127.0.0.1:18195/api/auth/config', timeout: 90000, reuseExistingServer: false },
    { command: 'npm run dev -- --port 5195', url: 'http://127.0.0.1:5195', timeout: 30000, reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18195', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-common-habits-e2e' } },
  ],
})
