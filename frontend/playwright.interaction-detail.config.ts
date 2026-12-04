import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const dist = resolve(process.cwd(), 'dist')

export default defineConfig({
  testDir: './tests',
  testMatch: /(?:interaction-detail-polish|focus-feedback|hierarchy-refinement|content-first|circle-home-hierarchy)[.]spec[.]ts/,
  timeout: 180000,
  expect: { timeout: 10000 },
  workers: 1,
  retries: 0,
  outputDir: '../runtime/ui-interaction-detail-20261201/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/ui-interaction-detail-20261201/browser-report.json' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5197',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'detail-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-layout-e2e.mjs',
      url: 'http://127.0.0.1:18117/api/health/ready',
      timeout: 90000,
      reuseExistingServer: false,
      env: {
        BETWEEN_LAYOUT_VALIDATION_PORT: '18117',
        BETWEEN_LAYOUT_VALIDATION_JAR: 'backend/target/zhijian-api.jar',
      },
    },
    {
      command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5197 --strictPort --outDir "${dist}"`,
      url: 'http://127.0.0.1:5197',
      timeout: 30000,
      reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18117' },
    },
  ],
})
