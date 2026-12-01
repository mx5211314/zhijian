import { defineConfig } from '@playwright/test'
import layout from './playwright.layout.config'
export default defineConfig({
  ...layout,
  testMatch: /(?:core-fixes|content-organization)[.]spec[.]ts/,
  use: { ...layout.use, baseURL: 'http://127.0.0.1:5182' },
  outputDir: '../runtime/core-fixes-20261126/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/core-fixes-20261126/browser-report.json' }],
  ],
  webServer: [
    {
      command: 'node ../scripts/run-layout-e2e.mjs',
      url: 'http://127.0.0.1:18089/api/auth/config',
      timeout: 60000,
      reuseExistingServer: false,
      env: { BETWEEN_LAYOUT_VALIDATION_PORT: '18089' },
    },
    {
      command: 'npm run dev -- --port 5182',
      url: 'http://127.0.0.1:5182',
      timeout: 30000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18089',
        BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-core-fixes',
      },
    },
  ],
})
