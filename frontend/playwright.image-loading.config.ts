import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: /image-loading[.]spec[.]ts/,
  timeout: 90000,
  expect: { timeout: 15000 },
  workers: 1,
  reporter: [['list']],
  outputDir: '../runtime/image-loading-validation-20261127/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5273',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'image-loading-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-image-loading-e2e.mjs',
      url: 'http://127.0.0.1:18173/api/auth/config',
      timeout: 90000,
      reuseExistingServer: false,
    },
    {
      command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5273',
      url: 'http://127.0.0.1:5273',
      timeout: 30000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18173',
        BETWEEN_VITE_CACHE_DIR: '../runtime/image-loading-validation-20261127/vite-cache',
      },
    },
  ],
})
