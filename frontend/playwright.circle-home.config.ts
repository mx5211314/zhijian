import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: 'circle-home-hierarchy.spec.ts',
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  reporter: [['list'], ['json', { outputFile: '../runtime/circle-home-hierarchy-validation-20261127/browser-report.json' }]],
  outputDir: '../runtime/circle-home-hierarchy-validation-20261127/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5187',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'circle-home-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [{
    command: 'node ../scripts/run-circle-home-e2e.mjs',
    url: 'http://127.0.0.1:18127/api/auth/config',
    timeout: 180000,
    reuseExistingServer: process.env.BETWEEN_CIRCLE_HOME_REUSE_BACKEND === 'true',
  }, {
    command: 'npm run dev -- --port 5187',
    cwd: process.env.BETWEEN_CIRCLE_HOME_FRONTEND ?? process.cwd(),
    url: 'http://127.0.0.1:5187',
    timeout: 180000,
    reuseExistingServer: process.env.BETWEEN_CIRCLE_HOME_REUSE_FRONTEND === 'true',
    env: { BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-circle-home-hierarchy', BETWEEN_API_URL: 'http://127.0.0.1:18127' },
  }],
})
