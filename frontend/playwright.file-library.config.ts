import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /file-library[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  reporter: [['list']],
  outputDir: '../runtime/file-library-validation-20261126/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5216',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
        (existsSync(localChrome) ? localChrome : undefined),
    },
  },
  projects: [{ name: 'file-library-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-file-library-e2e.mjs',
      url: 'http://127.0.0.1:18116/api/auth/config',
      timeout: 60000,
      reuseExistingServer: false,
    },
    {
      command: 'node ../scripts/serve-file-library-preview.mjs',
      url: 'http://127.0.0.1:5216',
      timeout: 30000,
      reuseExistingServer: false,
    },
  ],
})
