import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests', testMatch: /search-experience[.]spec[.]ts/,
  timeout: 90000, expect: { timeout: 15000 }, workers: 1, reporter: [['list']],
  outputDir: '../runtime/search-experience-e2e/results',
  use: { baseURL: 'http://127.0.0.1:5214', trace: 'retain-on-failure', screenshot: 'off',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined) },
  },
  projects: [{ name: 'search-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-search-experience-e2e.mjs', url: 'http://127.0.0.1:18114/api/auth/config', timeout: 240000, reuseExistingServer: false },
    { command: 'npm run dev -- --port 5214', url: 'http://127.0.0.1:5214', timeout: 120000, reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18114', BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-search-experience' } },
  ],
})
