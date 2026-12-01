import { defineConfig } from '@playwright/test'
import core from './playwright.core-fixes.config'

export default defineConfig({
  ...core,
  testMatch: /accessibility-dismiss[.]spec[.]ts/,
  webServer: process.env.BETWEEN_POPOVER_EXTERNAL_SERVER === 'true' ? undefined : core.webServer,
  outputDir: '../runtime/accessibility-dismiss-20261126/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/accessibility-dismiss-20261126/browser-report.json' }],
  ],
})
