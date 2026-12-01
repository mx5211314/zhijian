import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch:
    /(?:layout-hierarchy|homepage|content-organization|mobile-layout|profile-interaction|community|safety|public-sharing)[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/layout-final-validation-20261126/browser-report.json' }],
  ],
  outputDir: '../runtime/layout-final-validation-20261126/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'layout-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-layout-e2e.mjs',
      url: 'http://127.0.0.1:18086/api/auth/config',
      timeout: 60000,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --port 5174',
      url: 'http://127.0.0.1:5174',
      timeout: 30000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18086',
        BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-layout-final-e2e',
      },
    },
  ],
})
