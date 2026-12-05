import { defineConfig } from '@playwright/test'
import offline from './playwright.offline.config'

export default defineConfig({
  ...offline,
  testMatch: 'quick-participation.spec.ts',
  webServer: { ...(offline.webServer as object), url: 'http://127.0.0.1:5188/api/health/ready' },
  outputDir: '../runtime/quick-participation-20261205/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/quick-participation-20261205/browser-report.json' }],
  ],
})
