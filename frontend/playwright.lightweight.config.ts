import { defineConfig, devices } from '@playwright/test'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const { staged } = JSON.parse(
  readFileSync(new URL('../runtime/frontend-build-latest.json', import.meta.url), 'utf8'),
) as { staged: string }
const dist = resolve(process.env.BETWEEN_LIGHTWEIGHT_DIST ?? staged)
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  metadata: { lightweightDist: dist },
  testDir: './tests',
  testMatch:
    /(?:lightweight-experience|publish-preflight|publish-flow|circle-home-hierarchy)[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  retries: 0,
  outputDir: '../runtime/lightweight-experience-20261201/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/lightweight-experience-20261201/browser-report.json' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5197',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: existsSync(chrome) ? chrome : undefined },
  },
  projects: [{ name: 'lightweight-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-layout-e2e.mjs',
      url: 'http://127.0.0.1:18117/api/health/ready',
      timeout: 90000,
      reuseExistingServer: false,
      env: {
        BETWEEN_LAYOUT_VALIDATION_PORT: '18117',
        BETWEEN_LAYOUT_VALIDATION_JAR:
          'runtime/lightweight-experience-20261201/backend/target/zhijian-api.jar',
      },
    },
    {
      command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5197 --strictPort --outDir "${dist}"`,
      url: 'http://127.0.0.1:5197',
      timeout: 30000,
      reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18117' },
    },
  ],
})
