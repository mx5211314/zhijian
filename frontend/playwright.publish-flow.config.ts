import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /publish-flow[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 15000 },
  workers: 1,
  reporter: [['list']],
  outputDir: '../runtime/publish-flow-e2e/results',
  use: {
    baseURL: 'http://127.0.0.1:5217',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'publish-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-publish-flow-e2e.mjs',
      url: 'http://127.0.0.1:18117/api/auth/config',
      timeout: 60000,
      reuseExistingServer: false,
    },
  ],
})
