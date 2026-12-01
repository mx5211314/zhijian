import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /checklists[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  reporter: [['list']],
  outputDir: '../runtime/checklists-validation-20261126/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5189',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'checklists-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-checklists-e2e.mjs',
      url: 'http://127.0.0.1:18089/api/auth/config',
      timeout: 60000,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --port 5189',
      url: 'http://127.0.0.1:5189',
      timeout: 30000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18089',
        BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-checklists-e2e',
      },
    },
  ],
})
