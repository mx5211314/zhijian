import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const production = Boolean(process.env.SMART_ORGANIZATION_FRONTEND_DIR)
export default defineConfig({
  testDir: './tests', testMatch: 'smart-organization.spec.ts', timeout: 120000, workers: 1,
  expect: { timeout: 15000 }, reporter: [['list']],
  outputDir: production ? '../runtime/smart-organization/browser-production-results' : '../runtime/smart-organization/browser-results',
  use: { baseURL: 'http://127.0.0.1:5281', trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'smart-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-smart-organization-e2e.mjs', url: 'http://127.0.0.1:18181/api/auth/config', timeout: 90000, reuseExistingServer: false },
    { command: production ? 'node ../scripts/serve-smart-organization-preview.mjs' : 'npm run dev -- --port 5281', url: 'http://127.0.0.1:5281', timeout: 30000, reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18181', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-smart-organization' } },
  ],
})
