import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /mood-journals[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  reporter: [['list']],
  outputDir: resolve('..', 'runtime', 'mood-journals-20261126', 'browser-results'),
  use: {
    baseURL: 'http://127.0.0.1:5187',
    timezoneId: 'Asia/Shanghai',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
        (existsSync(localChrome) ? localChrome : undefined),
    },
  },
  projects: [{ name: 'mood-journals-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-mood-journals-e2e.mjs',
      url: 'http://127.0.0.1:18167/api/auth/config',
      timeout: 60000,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --port 5187',
      url: 'http://127.0.0.1:5187',
      timeout: 30000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18167',
        BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-mood-journals-e2e',
      },
    },
  ],
})
