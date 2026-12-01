import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests', testMatch: /shared-items[.]spec[.]ts/, timeout: 60000,
  expect: { timeout: 10000 }, workers: 1, reporter: [['list']],
  outputDir: '../runtime/shared-items-validation-20261126/browser-results',
  use: { baseURL: 'http://127.0.0.1:5225', actionTimeout: 10000, trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(localChrome) ? localChrome : undefined) } },
  projects: [{ name: 'shared-items-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-shared-items-e2e.mjs', url: 'http://127.0.0.1:18125/api/auth/config', timeout: 60000, reuseExistingServer: false },
    { command: 'node ../scripts/serve-shared-items-preview.mjs', url: 'http://127.0.0.1:5225', timeout: 30000, reuseExistingServer: false },
  ],
})
