import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests', testMatch: ['preservation.spec.ts', 'help-center.spec.ts', 'feedback.spec.ts'],
  workers: 1, timeout: 90000, expect: { timeout: 15000 }, reporter: [['list']],
  outputDir: '../runtime/preservation-validation/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5296', trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  webServer: [
    { command: 'node ../scripts/run-preservation-e2e.mjs', url: 'http://127.0.0.1:18396/api/auth/config', timeout: 60000, reuseExistingServer: false },
    { command: 'npm run dev -- --port 5296', url: 'http://127.0.0.1:5296', timeout: 60000, reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18396', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-preservation' } },
  ],
})
