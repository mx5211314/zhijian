import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const reuse = process.env.BETWEEN_RELATIONSHIPS_REUSE === 'true'
export default defineConfig({
  testDir: './tests', testMatch: /relationships[.]spec[.]ts/,
  timeout: 90000, expect: { timeout: 12000 }, workers: 1,
  reporter: [['list'], ['json', { outputFile: '../runtime/relationships-validation-20261127/browser-report.json' }]],
  outputDir: '../runtime/relationships-validation-20261127/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5293', timezoneId: 'Asia/Shanghai', trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'relationships-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-relationships-e2e.mjs', url: 'http://127.0.0.1:18293/api/auth/config', timeout: 90000, reuseExistingServer: reuse },
    { command: 'npm run dev -- --port 5293', url: 'http://127.0.0.1:5293', timeout: 45000, reuseExistingServer: reuse, env: { BETWEEN_API_URL: 'http://127.0.0.1:18293', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-relationships' } },
  ],
})
