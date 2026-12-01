import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const external = process.env.BETWEEN_TOUCH_EXTERNAL_SERVER === 'true'
export default defineConfig({
  testDir: './tests',
  testMatch: /touch-gestures[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  outputDir: '../runtime/touch-20261127/browser-results',
  reporter: [['list'], ['json', { outputFile: '../runtime/touch-20261127/browser-report.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:5199',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [
    { name: 'touch-chromium', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium' } },
  ],
  webServer: external
    ? undefined
    : [
        {
          command: 'node ../scripts/run-touch-e2e.mjs',
          url: 'http://127.0.0.1:18129/api/auth/config',
          timeout: 90000,
          reuseExistingServer: false,
        },
        {
          command: 'npm run dev -- --port 5199',
          url: 'http://127.0.0.1:5199',
          timeout: 45000,
          reuseExistingServer: false,
          env: {
            BETWEEN_API_URL: 'http://127.0.0.1:18129',
            BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-touch',
          },
        },
      ],
})
