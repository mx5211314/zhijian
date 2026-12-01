import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /post-detail[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  reporter: [['list']],
  outputDir: '../runtime/detail-page-validation-20261127/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5198',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'post-detail-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-post-detail-e2e.mjs', url: 'http://127.0.0.1:18098/api/auth/config', timeout: 90000, reuseExistingServer: false },
    { command: 'npm run dev -- --port 5198', url: 'http://127.0.0.1:5198', timeout: 45000, reuseExistingServer: false, env: { BETWEEN_API_URL: 'http://127.0.0.1:18098', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-post-detail-e2e' } },
  ],
})
