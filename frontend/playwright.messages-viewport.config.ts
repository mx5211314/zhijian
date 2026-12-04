import { defineConfig } from '@playwright/test'
import offline from './playwright.offline.config'

export default defineConfig({
  ...offline,
  testMatch: 'messages-viewport.spec.ts',
  outputDir: '../runtime/messages-viewport-20261204/browser-results',
  reporter: [['list'], ['json', { outputFile: '../runtime/messages-viewport-20261204/browser-report.json' }]],
})
