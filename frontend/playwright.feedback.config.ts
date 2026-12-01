import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: 'error-feedback.spec.ts',
  timeout: 45000,
  workers: 1,
  reporter: [['list']],
  outputDir: '../runtime/feedback-validation/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5197',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev -- --port 5197',
    url: 'http://127.0.0.1:5197',
    timeout: 60000,
    reuseExistingServer: !process.env.CI,
    env: { BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-feedback' },
  },
})
