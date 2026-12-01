import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /publish-preflight[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 15000 },
  workers: 1,
  reporter: [
    ['list'],
    [
      'json',
      {
        outputFile:
          process.env.BETWEEN_PREFLIGHT_RESULTS ?? '../runtime/publish-preflight-results.json',
      },
    ],
  ],
  outputDir: '../runtime/publish-preflight-browser',
  use: {
    baseURL: 'http://127.0.0.1:5239',
    serviceWorkers: 'block',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  webServer: {
    command: 'node ../scripts/run-publish-flow-e2e.mjs',
    url: 'http://127.0.0.1:18139/api/auth/config',
    timeout: 90000,
    reuseExistingServer: false,
    env: { BETWEEN_PUBLISH_TEST_API_PORT: '18139', BETWEEN_PUBLISH_TEST_SITE_PORT: '5239' },
  },
})
