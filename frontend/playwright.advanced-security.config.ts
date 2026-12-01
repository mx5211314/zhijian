import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: 'advanced-account-security.spec.ts',
  outputDir: '../runtime/advanced-security-e2e/browser-results',
  workers: 1,
  timeout: 90000,
  expect: { timeout: 20000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5179',
    trace: 'retain-on-failure',
    screenshot: 'off',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'advanced-security', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-advanced-security-e2e.mjs',
      url: 'http://127.0.0.1:18282/api/auth/config',
      timeout: 120000,
      reuseExistingServer: false,
    },
    {
      command: 'node node_modules/vite/bin/vite.js --host localhost --port 5179',
      url: 'http://localhost:5179',
      timeout: 60000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18282',
        BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-advanced-security-e2e',
      },
    },
  ],
})
