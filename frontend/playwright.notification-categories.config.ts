import { defineConfig } from '@playwright/test'
import layout from './playwright.layout.config'

export default defineConfig({
  ...layout,
  testMatch: /notification-categories[.]spec[.]ts/,
  use: { ...layout.use, baseURL: 'http://127.0.0.1:5196' },
  outputDir: '../runtime/notification-categories-20261127/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/notification-categories-20261127/browser-report.json' }],
  ],
  webServer: [
    {
      command: 'node ../scripts/run-layout-e2e.mjs',
      url: 'http://127.0.0.1:18216/api/auth/config',
      timeout: 180000,
      reuseExistingServer: false,
      env: {
        BETWEEN_LAYOUT_VALIDATION_PORT: '18216',
        BETWEEN_LAYOUT_VALIDATION_JAR:
          'runtime/notification-categories-20261127/backend/target/zhijian-api.jar',
      },
    },
    {
      command: 'npm run dev -- --port 5196',
      url: 'http://127.0.0.1:5196',
      timeout: 60000,
      reuseExistingServer: false,
      env: {
        BETWEEN_API_URL: 'http://127.0.0.1:18216',
        BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-notification-categories',
      },
    },
  ],
})
