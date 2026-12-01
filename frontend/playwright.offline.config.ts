import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: 'offline-writing.spec.ts',
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  outputDir: '../runtime/offline-writing-browser-results',
  reporter: [['list'], ['json', { outputFile: '../runtime/offline-writing-browser-result.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:5188',
    serviceWorkers: 'allow',
    trace: 'retain-on-failure',
    screenshot: 'off',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'offline-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node ../scripts/run-offline-e2e.mjs',
    url: 'http://127.0.0.1:5188/api/auth/config',
    timeout: 90000,
    reuseExistingServer: false,
  },
})
