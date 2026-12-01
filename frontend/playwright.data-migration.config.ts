import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests', testMatch: /data-migration[.]spec[.]ts/, workers: 1, timeout: 90000,
  expect: { timeout: 15000 }, reporter: [['list']],
  outputDir: '../runtime/data-migration-validation-20261127/browser-results',
  use: { baseURL: 'http://127.0.0.1:5126', trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) } },
  projects: [{ name: 'migration-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-data-migration-e2e.mjs', url: 'http://127.0.0.1:18126/api/auth/config', timeout: 90000, reuseExistingServer: false },
    { command: 'npm run dev -- --port 5126', url: 'http://127.0.0.1:5126', timeout: 60000, reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18126', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-data-migration' } },
  ],
})
