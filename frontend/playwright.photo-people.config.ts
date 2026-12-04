import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /(photo-people|photos)[.]spec[.]ts/,
  timeout: 90000,
  expect: { timeout: 12000 },
  workers: 1,
  reporter: [['list']],
  outputDir: '../runtime/photo-people-validation-20261126/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5256',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
        (existsSync(localChrome) ? localChrome : undefined),
    },
  },
  projects: [{ name: 'photo-people-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-photo-people-e2e.mjs',
      url: 'http://127.0.0.1:18156/api/auth/config',
      timeout: 90000,
      reuseExistingServer: false,
    },
    {
      command: 'node ../scripts/serve-photo-people-preview.mjs',
      url: 'http://127.0.0.1:5256',
      timeout: 30000,
      reuseExistingServer: false,
    },
  ],
})
