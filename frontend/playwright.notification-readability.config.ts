import { defineConfig, devices } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const staged = process.env.BETWEEN_NOTIFICATION_READABILITY_DIST ??
  JSON.parse(readFileSync(new URL('../runtime/frontend-build-latest.json', import.meta.url), 'utf8')).staged
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'

export default defineConfig({
  testDir: './tests',
  testMatch: /(?:notification-readability|interface-refinement|notifications-folders)[.]spec[.]ts/,
  timeout: 120000,
  expect: { timeout: 10000 },
  workers: 1,
  retries: 0,
  outputDir: '../runtime/ui-notification-readability-20261201/browser-results',
  reporter: [['list'], ['json', { outputFile: '../runtime/ui-notification-readability-20261201/browser-report.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:5197',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'notification-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-layout-e2e.mjs',
      url: 'http://127.0.0.1:18217/api/health/ready',
      timeout: 90000,
      reuseExistingServer: false,
      env: { BETWEEN_LAYOUT_VALIDATION_PORT: '18217', BETWEEN_LAYOUT_VALIDATION_JAR: 'runtime/ui-notification-readability-20261201/backend/target/zhijian-api.jar' },
    },
    {
      command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5197 --strictPort --outDir "${resolve(staged)}"`,
      url: 'http://127.0.0.1:5197',
      timeout: 30000,
      reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18217' },
    },
  ],
})
