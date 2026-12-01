import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const validation = process.env.BETWEEN_NOTIFICATION_E2E_DIRECTORY ?? resolve('..', 'runtime', 'notification-e2e')
process.env.BETWEEN_NOTIFICATION_E2E_URL = 'http://127.0.0.1:5181'
process.env.BETWEEN_NOTIFICATION_MAILBOX_URL = 'http://127.0.0.1:18134'

export default defineConfig({
  testDir: './tests', testMatch: /notification-preferences[.]spec[.]ts/,
  timeout: 60000, expect: { timeout: 10000 }, workers: 1, reporter: [['list']],
  outputDir: resolve(validation, 'browser-results'),
  use: {
    baseURL: process.env.BETWEEN_NOTIFICATION_E2E_URL,
    timezoneId: 'America/Los_Angeles',
    trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(localChrome) ? localChrome : undefined) },
  },
  projects: [{ name: 'notification-preferences-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-notification-preferences-e2e.mjs', url: 'http://127.0.0.1:18131/api/auth/config', timeout: 60000, reuseExistingServer: false },
    { command: 'npm run dev -- --port 5181', url: 'http://127.0.0.1:5181', timeout: 30000, reuseExistingServer: false, env: { BETWEEN_API_URL: 'http://127.0.0.1:18131', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-notification-preferences-e2e' } },
  ],
})
