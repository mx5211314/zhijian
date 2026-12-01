import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const reuse = process.env.BETWEEN_BROWSING_REUSE_SERVER === 'true'
export default defineConfig({
  testDir: './tests', testMatch: /browsing-memory[.]spec[.]ts/,
  timeout: 90000, expect: { timeout: 15000 }, workers: 1, reporter: [['list']],
  outputDir: '../runtime/browsing-memory-validation-20261127/browser-results',
  use: {
    baseURL: 'http://127.0.0.1:5191', trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'browsing-memory-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-browsing-memory-e2e.mjs', url: 'http://127.0.0.1:18091/api/auth/config', timeout: 90000, reuseExistingServer: reuse },
    { command: 'npm run dev -- --port 5191', url: 'http://127.0.0.1:5191', timeout: 45000, reuseExistingServer: reuse, env: { BETWEEN_API_URL: 'http://127.0.0.1:18091', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-browsing-memory' } },
  ],
})
