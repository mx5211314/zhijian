import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests', testMatch: /circle-organization[.]spec[.]ts/, timeout: 60000,
  expect: { timeout: 10000 }, workers: 1, reporter: [['list']],
  outputDir: '../runtime/circle-organization-20261127/browser-results',
  use: { baseURL: 'http://127.0.0.1:5213', trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) } },
  projects: [{ name: 'circle-organization-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-circle-organization-e2e.mjs', url: 'http://127.0.0.1:18113/api/auth/config', timeout: 180000, reuseExistingServer: false },
    { command: 'node ../scripts/serve-circle-organization-preview.mjs', url: 'http://127.0.0.1:5213', timeout: 30000, reuseExistingServer: false },
  ],
})
