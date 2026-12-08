import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(localChrome) ? localChrome : undefined)

export default defineConfig({
  testDir: './tests',
  testIgnore: ['offline-writing.spec.ts', 'notification-preferences.spec.ts', 'time-capsules.spec.ts', 'monitoring.spec.ts', 'reading-polish.spec.ts', 'circle-tools.spec.ts'],
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-e2e-backend.mjs',
      url: 'http://127.0.0.1:18081/api/auth/config',
      timeout: 60000,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --port 5174',
      url: 'http://127.0.0.1:5174',
      timeout: 30000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18081',
        BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-e2e',
      },
    },
  ],
})
