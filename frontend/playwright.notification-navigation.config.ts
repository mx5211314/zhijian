import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests', testMatch: /notification-navigation[.]spec[.]ts/, workers: 1, timeout: 120000,
  expect: { timeout: 20000 }, reporter: [['list'], ['json', { outputFile: '../runtime/notification-navigation-20261127/browser-report.json' }]],
  outputDir: '../runtime/notification-navigation-20261127/browser-results',
  use: { baseURL: 'http://127.0.0.1:5207', actionTimeout: 20000, navigationTimeout: 60000, trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) } },
  projects: [{ name: 'notification-navigation-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.BETWEEN_NOTIFICATION_NAVIGATION_EXTERNAL === '1' ? undefined : [
    { command: 'node ../scripts/run-notification-navigation-e2e.mjs', url: 'http://127.0.0.1:18107/api/auth/config', timeout: 180000, reuseExistingServer: false },
    { command: 'npm run dev -- --port 5207', url: 'http://127.0.0.1:5207/api/auth/config', timeout: 120000, reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18107', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-notification-navigation' } },
  ],
})
