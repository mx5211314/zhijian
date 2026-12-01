import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /action-undo[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  reporter: [['list']],
  outputDir: '../runtime/action-undo-e2e/results',
  use: {
    baseURL: 'http://127.0.0.1:5247',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'undo-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-action-undo-e2e.mjs', url: 'http://127.0.0.1:18137/api/auth/config', timeout: 60000, reuseExistingServer: false },
    {
      command: 'npm run dev -- --port 5247', url: 'http://127.0.0.1:5247', timeout: 30000, reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18137', BETWEEN_VITE_CACHE_DIR: '../runtime/action-undo-vite-cache' },
    },
  ],
})
