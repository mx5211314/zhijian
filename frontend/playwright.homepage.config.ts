import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests', testMatch: /homepage[.]spec[.]ts/, timeout: 60000,
  expect: { timeout: 10000 }, workers: 1, reporter: [['list']],
  outputDir: '../runtime/homepage-validation-20261126/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5198', trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'homepage-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-homepage-e2e.mjs', url: 'http://127.0.0.1:18098/api/auth/config', timeout: 60000, reuseExistingServer: false },
    { command: 'node ../scripts/serve-homepage-preview.mjs', url: 'http://127.0.0.1:5198', timeout: 30000, reuseExistingServer: false },
  ],
})
