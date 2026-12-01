import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: 'monitoring.spec.ts',
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
  reporter: [['list']],
  outputDir: '../runtime/monitoring-validation-20261127/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5297',
    launchOptions: { executablePath: existsSync(chrome) ? chrome : undefined },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node ../scripts/run-monitoring-e2e.mjs',
      url: 'http://127.0.0.1:18197/api/auth/config',
      timeout: 90000,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --port 5297',
      url: 'http://127.0.0.1:5297',
      timeout: 30000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18197',
        BETWEEN_VITE_CACHE_DIR: '../runtime/monitoring-vite-cache',
      },
    },
  ],
})
