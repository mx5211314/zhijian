import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /footprints[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  reporter: [['list']],
  outputDir: '../runtime/footprints-validation-20261126/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5191',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
        (existsSync(localChrome) ? localChrome : undefined),
    },
  },
  projects: [{ name: 'footprints-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-footprints-e2e.mjs',
      url: 'http://127.0.0.1:18091/api/auth/config',
      timeout: 60000,
      reuseExistingServer: false,
    },
    {
      command: 'node ../scripts/serve-footprints-preview.mjs',
      url: 'http://127.0.0.1:5191',
      timeout: 30000,
      reuseExistingServer: false,
    },
  ],
})
