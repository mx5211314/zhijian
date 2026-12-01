import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /site-operations[.]spec[.]ts/,
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  reporter: [['list']],
  outputDir: '../runtime/operations-validation-20261126/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5260',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'operations-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-operations-e2e.mjs',
      url: 'http://127.0.0.1:18160/api/auth/config',
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command:
        'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5260 --strictPort --outDir ../runtime/operations-validation-20261126/dist',
      url: 'http://127.0.0.1:5260',
      reuseExistingServer: false,
      timeout: 30000,
    },
  ],
})
