import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests', testMatch: /record-sorting[.]spec[.]ts/,
  timeout: 120000, expect: { timeout: 20000 }, workers: 1, reporter: [['list']],
  outputDir: '../runtime/record-sorting-validation-20261127/e2e/results',
  use: {
    baseURL: 'http://127.0.0.1:5397', trace: 'retain-on-failure', screenshot: 'off',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'sorting-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-record-sorting-e2e.mjs', url: 'http://127.0.0.1:18967/api/auth/config', timeout: 240000, reuseExistingServer: false },
    { command: 'npm run dev -- --port 5397', url: 'http://127.0.0.1:5397', timeout: 120000, reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18967', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-record-sorting' } },
  ],
})
