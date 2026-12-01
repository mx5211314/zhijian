import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const snapshot = process.env.BETWEEN_NOTIFICATION_GROUPING_SNAPSHOT === '1'
const report = process.argv.includes('--list') ? 'browser-config-list-report.json' : 'browser-report.json'
export default defineConfig({
  testDir: './tests', testMatch: /notification-grouping[.]spec[.]ts/, workers: 1, timeout: 180000,
  expect: { timeout: 20000 }, reporter: [['list'], ['json', { outputFile: '../runtime/notification-grouping-20261127/' + report }]],
  outputDir: '../runtime/notification-grouping-20261127/browser-results',
  use: { baseURL: 'http://127.0.0.1:52971', actionTimeout: 60000, navigationTimeout: 60000, trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) } },
  projects: [{ name: 'grouping-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.BETWEEN_NOTIFICATION_GROUPING_EXTERNAL === '1' ? undefined : [
    { command: 'node ../scripts/run-layout-e2e.mjs', url: 'http://127.0.0.1:18971/api/auth/config', timeout: 240000, reuseExistingServer: false,
      stdout: 'pipe', stderr: 'pipe',
      env: { BETWEEN_LAYOUT_VALIDATION_PORT: '18971', BETWEEN_LAYOUT_VALIDATION_JAR: process.env.BETWEEN_NOTIFICATION_GROUPING_JAR ??
        (snapshot ? 'runtime/notification-grouping-20261127/backend-verified/target/zhijian-api.jar' : 'backend/target/zhijian-api.jar') } },
    { command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 52971 --outDir ' + (snapshot ? '../dist-final' : 'dist'),
      cwd: snapshot ? '../runtime/notification-grouping-20261127/frontend-verified' : undefined, url: 'http://127.0.0.1:52971/api/auth/config', timeout: 180000, reuseExistingServer: false,
      stdout: 'pipe', stderr: 'pipe',
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18971', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-notification-grouping' } },
  ],
})
