import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const source = process.env.BETWEEN_ACTIVITY_CLARITY_DIST
if (!source) throw new Error('请用 BETWEEN_ACTIVITY_CLARITY_DIST 固定受测构建')
const dist = resolve(source)
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const backendJar = 'runtime/activity-form-clarity-20261201/backend/target/zhijian-api.jar'
export default defineConfig({
  metadata: { testedDist: dist, backendJar },
  testDir: './tests',
  testMatch: /(?:activity-clarity|activities)[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  retries: 0,
  outputDir: '../runtime/activity-form-clarity-20261201/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/activity-form-clarity-20261201/browser-report.json' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5207',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: existsSync(chrome) ? chrome : undefined },
  },
  projects: [{ name: 'activity-clarity-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-layout-e2e.mjs',
      url: 'http://127.0.0.1:18127/api/auth/config',
      timeout: 90000,
      reuseExistingServer: false,
      env: { BETWEEN_LAYOUT_VALIDATION_PORT: '18127', BETWEEN_LAYOUT_VALIDATION_JAR: backendJar },
    },
    {
      command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5207 --strictPort --outDir "${dist}"`,
      url: 'http://127.0.0.1:5207',
      timeout: 30000,
      reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18127' },
    },
  ],
})
