import { defineConfig } from '@playwright/test'
import reading from './playwright.reading.config'

export default defineConfig({
  ...reading,
  testMatch: /all-pages-review[.]spec[.]ts/,
  outputDir: '../runtime/all-pages-review-20261210/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/all-pages-review-20261210/browser-report.json' }],
  ],
})
