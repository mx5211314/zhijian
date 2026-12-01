import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /(deletion-protection|record-protection)[.]spec[.]ts/,
  timeout: 90000,
  expect: { timeout: 15000 },
  workers: 1,
  reporter: [['list']],
  outputDir: '../runtime/deletion-protection-e2e/results',
  use: {
    baseURL: 'http://127.0.0.1:5257',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'deletion-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-deletion-protection-e2e.mjs',
      url: 'http://127.0.0.1:18157/api/auth/config',
      timeout: 90000,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --port 5257',
      url: 'http://127.0.0.1:5257',
      timeout: 60000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18157',
        BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-deletion-protection',
      },
    },
  ],
})
