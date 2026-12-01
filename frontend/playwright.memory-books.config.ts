import { defineConfig } from '@playwright/test'
import main from './playwright.config'

export default defineConfig({
  ...main,
  testMatch: 'memory-books.spec.ts',
  outputDir: '../runtime/memorybooks-browser',
  webServer: process.env.BETWEEN_MEMORYBOOKS_BASE_URL ? [] : main.webServer,
  use: {
    ...main.use,
    baseURL: process.env.BETWEEN_MEMORYBOOKS_BASE_URL ?? main.use?.baseURL,
  },
})
