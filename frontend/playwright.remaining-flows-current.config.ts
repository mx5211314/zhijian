import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const source = process.env.BETWEEN_READING_DIST
if (!source) throw new Error('请用 BETWEEN_READING_DIST 指定本轮已校验的构建')
const dist = resolve(source)
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /(?:account|time-capsules|timeline-usability|collaborative-writing)[.]spec[.]ts/,
  workers: 1,
  retries: 0,
  timeout: 60000,
  expect: { timeout: 10000 },
  outputDir: '../runtime/all-pages-review-20261210/remaining-flows-current-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/all-pages-review-20261210/remaining-flows-current-report.json' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5223',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    launchOptions: { executablePath: existsSync(chrome) ? chrome : undefined },
    timezoneId: 'Asia/Shanghai',
  },
  projects: [{ name: 'reading-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-layout-e2e.mjs',
      url: 'http://127.0.0.1:18143/api/health/ready',
      timeout: 90000,
      reuseExistingServer: false,
      env: {
        BETWEEN_LAYOUT_VALIDATION_PORT: '18143',
        BETWEEN_LAYOUT_VALIDATION_JAR: 'backend/target/zhijian-api.jar',
      },
    },
    {
      command:
        'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5223 --strictPort --outDir "' +
        dist +
        '"',
      url: 'http://127.0.0.1:5223',
      timeout: 30000,
      reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18143' },
    },
  ],
})
