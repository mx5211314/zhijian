import { defineConfig } from '@playwright/test'
import main from './playwright.config'

const backendPort = process.env.MEMORY_BOOK_OUTPUT_BACKEND_PORT ?? '18237'
const frontendPort = process.env.MEMORY_BOOK_OUTPUT_FRONTEND_PORT ?? '5197'

export default defineConfig({
  ...main,
  testMatch: 'memory-book-output.spec.ts',
  outputDir: '../runtime/memory-book-output/browser',
  timeout: 120000,
  webServer: process.env.BETWEEN_MEMORYBOOK_OUTPUT_BASE_URL
    ? []
    : [
        {
          command: 'node ../scripts/run-memory-book-output-e2e.mjs',
          url: 'http://127.0.0.1:' + backendPort + '/api/auth/config',
          timeout: 90000,
          reuseExistingServer: false,
          env: { MEMORY_BOOK_OUTPUT_BACKEND_PORT: backendPort },
        },
        {
          command: 'npm run dev -- --port ' + frontendPort,
          url: 'http://127.0.0.1:' + frontendPort,
          timeout: 45000,
          reuseExistingServer: false,
          env: {
            BETWEEN_API_URL: 'http://127.0.0.1:' + backendPort,
            BETWEEN_VITE_CACHE_DIR: 'node_modules/.vite-memory-book-output',
          },
        },
      ],
  use: {
    ...main.use,
    baseURL: process.env.BETWEEN_MEMORYBOOK_OUTPUT_BASE_URL ?? 'http://127.0.0.1:' + frontendPort,
  },
})
