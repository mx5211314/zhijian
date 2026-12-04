import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const dist = process.env.BETWEEN_STORY_CONTROLS_DIST
if (!dist) throw new Error('请先构建前端并指定 BETWEEN_STORY_CONTROLS_DIST')
const jar = 'runtime/story-controls-20261201/backend/target/zhijian-api.jar'
const output = process.env.BETWEEN_STORY_CONTROLS_REGRESSION ? 'browser-regression' : 'browser'
export default defineConfig({
  metadata: { testedDist: dist, backendJar: jar },
  testDir: './tests',
  testMatch: process.env.BETWEEN_STORY_CONTROLS_REGRESSION ? /(story-controls|content-organization|action-undo|browsing-memory)[.]spec[.]ts/ : /story-controls[.]spec[.]ts/,
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  retries: 0,
  outputDir: `../runtime/story-controls-20261201/${output}-results`,
  reporter: [['list'], ['json', { outputFile: `../runtime/story-controls-20261201/${output}-report.json` }]],
  use: {
    baseURL: 'http://127.0.0.1:5214',
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: existsSync(chrome) ? chrome : undefined },
  },
  projects: [{ name: 'story-controls-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node ../scripts/run-layout-e2e.mjs', url: 'http://127.0.0.1:18134/api/health/ready', timeout: 90000, reuseExistingServer: false, env: { BETWEEN_LAYOUT_VALIDATION_PORT: '18134', BETWEEN_LAYOUT_VALIDATION_JAR: jar } },
    { command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5214 --strictPort --outDir "${dist}"`, url: 'http://127.0.0.1:5214', timeout: 30000, reuseExistingServer: false, env: { BETWEEN_API_URL: 'http://127.0.0.1:18134' } },
  ],
})
