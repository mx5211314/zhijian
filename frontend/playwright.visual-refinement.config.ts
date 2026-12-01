import { defineConfig, devices } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { staged } = JSON.parse(
  readFileSync(new URL('../runtime/frontend-build-latest.json', import.meta.url), 'utf8'),
) as { staged: string }
const dist = (process.env.BETWEEN_VISUAL_REFINEMENT_DIST ?? staged).replaceAll('\\', '/')
if (!/^[A-Za-z0-9:._/-]+$/.test(dist)) throw new Error('验证构建路径无效')
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'

export default defineConfig({
  testDir: './tests',
  testMatch: /(?:visual-refinement|accessibility|interface-refinement)[.]spec[.]ts/,
  timeout: 180000,
  expect: { timeout: 10000 },
  workers: 1,
  retries: 0,
  outputDir: '../runtime/ui-comprehensive-refinement/full-route-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/ui-comprehensive-refinement/full-route-report.json' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5188',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
        (existsSync(chrome) ? chrome : undefined),
    },
  },
  projects: [{ name: 'visual-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node ../scripts/run-layout-e2e.mjs',
      url: 'http://127.0.0.1:18105/api/health/ready',
      timeout: 90000,
      reuseExistingServer: false,
      env: {
        BETWEEN_LAYOUT_VALIDATION_PORT: '18105',
        BETWEEN_LAYOUT_VALIDATION_JAR: process.env.BETWEEN_LAYOUT_VALIDATION_JAR ??
          'runtime/ui-comprehensive-refinement/backend-current-20261130/target/zhijian-api.jar',
      },
    },
    {
      command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5188 --strictPort --outDir "${resolve(dist)}"`,
      url: 'http://127.0.0.1:5188',
      timeout: 30000,
      reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18105' },
    },
  ],
})
