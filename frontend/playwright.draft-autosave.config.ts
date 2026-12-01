import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: 'draft-autosave.spec.ts',
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  outputDir: '../runtime/draft-autosave-browser-results',
  reporter: [['list'], ['json', { outputFile: '../runtime/draft-autosave-browser-result.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:5237',
    serviceWorkers: 'allow',
    trace: 'retain-on-failure',
    screenshot: 'off',
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'draft-autosave-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-draft-autosave-e2e.mjs',
      url: 'http://127.0.0.1:18117/api/auth/config',
      timeout: 180000,
      reuseExistingServer: false,
    },
    {
      command: 'node ../scripts/serve-draft-autosave-preview.mjs',
      url: 'http://127.0.0.1:5237',
      timeout: 45000,
      reuseExistingServer: false,
    },
  ],
})
