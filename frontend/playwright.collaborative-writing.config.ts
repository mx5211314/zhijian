import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /collaborative-writing[.]spec[.]ts/,
  workers: 1,
  timeout: 90000,
  expect: { timeout: 12000 },
  reporter: [['list']],
  outputDir: '../runtime/collaborative-writing-validation-20261126/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5193',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'collaborative-writing-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-collaborative-writing-e2e.mjs',
      url: 'http://127.0.0.1:18093/api/auth/config',
      timeout: 90000,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --port 5193',
      url: 'http://127.0.0.1:5193',
      timeout: 30000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18093',
        BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-collaborative-writing',
      },
    },
  ],
})
