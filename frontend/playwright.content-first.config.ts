import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const dist = process.env.BETWEEN_CONTENT_FIRST_DIST
if (!dist) throw new Error('请通过 BETWEEN_CONTENT_FIRST_DIST 固定本轮受测构建')
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  metadata: { contentFirstDist: resolve(dist) },
  testDir: './tests',
  testMatch: /content-first[.]spec[.]ts/,
  timeout: 90000,
  expect: { timeout: 10000 },
  workers: 1, retries: 0,
  outputDir: '../runtime/ui-content-first-20261201/browser-results',
  reporter: [['list'], ['json', { outputFile: '../runtime/ui-content-first-20261201/browser-report.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:5208', actionTimeout: 10000,
    trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: existsSync(chrome) ? chrome : undefined },
  },
  projects: [{ name: 'content-first-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-layout-e2e.mjs', url: 'http://127.0.0.1:18128/api/health/ready', timeout: 90000, reuseExistingServer: false,
      env: { BETWEEN_LAYOUT_VALIDATION_PORT: '18128', BETWEEN_LAYOUT_VALIDATION_JAR: 'runtime/ui-content-first-20261201/backend/target/zhijian-api.jar' } },
    { command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5208 --strictPort --outDir "${resolve(dist)}"`,
      url: 'http://127.0.0.1:5208', timeout: 30000, reuseExistingServer: false, env: { BETWEEN_API_URL: 'http://127.0.0.1:18128' } },
  ],
})
