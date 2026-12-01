import { defineConfig } from '@playwright/test'
import layout from './playwright.layout.config'

export default defineConfig({
  ...layout,
  testMatch: /(?:notifications-folders|notification-polish|content-organization)[.]spec[.]ts/,
  use: { ...layout.use, baseURL: 'http://127.0.0.1:5184' },
  outputDir: '../runtime/notifications-folders-20261126/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/notifications-folders-20261126/browser-report.json' }],
  ],
  webServer:
    process.env.BETWEEN_NOTIFICATION_FOLDERS_EXTERNAL === 'true'
      ? undefined
      : [
          {
            command: 'node ../scripts/run-layout-e2e.mjs',
            url: 'http://127.0.0.1:18090/api/auth/config',
            timeout: 60000,
            reuseExistingServer: false,
            env: { BETWEEN_LAYOUT_VALIDATION_PORT: '18090' },
          },
          {
            command: 'npm run dev -- --port 5184',
            url: 'http://127.0.0.1:5184',
            timeout: 30000,
            reuseExistingServer: false,
            env: {
              BETWEEN_API_URL: 'http://127.0.0.1:18090',
              BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-notifications-folders',
            },
          },
        ],
})
