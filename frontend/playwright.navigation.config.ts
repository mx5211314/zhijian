import { defineConfig } from '@playwright/test'
import base from './playwright.config'
import { resolve } from 'node:path'

if (!process.env.NAV_DIST) throw new Error('请明确设置隔离验证使用的 NAV_DIST')

export default defineConfig({
  ...base,
  testMatch: ['navigation-latency.spec.ts', 'navigation-access.spec.ts', 'navigation-runtime.spec.ts', 'preservation.spec.ts'],
  use: { ...base.use, serviceWorkers: 'block' },
  webServer: [
    {
      command: 'node ../scripts/run-e2e-backend.mjs',
      url: 'http://127.0.0.1:18081/api/auth/config',
      timeout: 60000, reuseExistingServer: false,
    },
    {
      command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5174 --outDir ' + JSON.stringify(resolve(process.env.NAV_DIST)),
      url: 'http://127.0.0.1:5174', timeout: 30000, reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18081' },
    },
  ],
})
