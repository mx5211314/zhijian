import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests', testMatch: /circle-todos[.]spec[.]ts/,
  workers: 1, timeout: 90000, expect: { timeout: 12000 }, reporter: [['list']],
  outputDir: '../runtime/circle-todos-validation/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5215', trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'circle-todos-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-circle-todos-e2e.mjs', url: 'http://127.0.0.1:18115/api/auth/config', timeout: 90000, reuseExistingServer: false },
    { command: 'npm run dev -- --port 5215', url: 'http://127.0.0.1:5215', timeout: 45000, reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18115', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-circle-todos' } },
  ],
})
