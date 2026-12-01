import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const validation = resolve(
  '..',
  process.env.BETWEEN_ACCOUNT_SECURITY_E2E_DIRECTORY ?? 'runtime/account-security-e2e',
)
process.env.ACCOUNT_SECURITY_MAILBOX_URL = 'http://127.0.0.1:18180'

export default defineConfig({
  testDir: './tests',
  testMatch: ['account-devices.spec.ts', 'account-security-hardening.spec.ts'],
  outputDir: resolve(validation, 'browser-results'),
  timeout: 90000,
  expect: { timeout: 20000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5179',
    trace: 'retain-on-failure',
    screenshot: 'off',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
        (existsSync(localChrome) ? localChrome : undefined),
    },
  },
  projects: [{ name: 'account-security', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-account-security-e2e.mjs',
      url: 'http://127.0.0.1:18179/api/auth/config',
      timeout: 120000,
      reuseExistingServer: false,
    },
    {
      command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5179',
      url: 'http://127.0.0.1:5179',
      timeout: 60000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18179',
        BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-account-security-e2e',
      },
    },
  ],
})
