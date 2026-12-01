import { defineConfig } from '@playwright/test'
import { readFileSync } from 'node:fs'
import layout from './playwright.layout.config'

const { staged } = JSON.parse(
  readFileSync(new URL('../runtime/frontend-build-latest.json', import.meta.url), 'utf8'),
) as { staged: string }
const stagedPath = (process.env.BETWEEN_INTERFACE_REFINEMENT_DIST ?? staged).split(String.fromCharCode(92)).join('/')
if (!/^[A-Za-z0-9:._/-]+$/.test(stagedPath)) throw new Error('验证构建路径无效')

export default defineConfig({
  ...layout,
  testMatch: /(?:interface-refinement|core-fixes|notifications-folders|notification-polish|content-organization|circle-organization)[.]spec[.]ts/,
  use: { ...layout.use, baseURL: 'http://127.0.0.1:5184' },
  outputDir: '../runtime/ui-layout-20261128/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/ui-layout-20261128/browser-report.json' }],
  ],
  webServer: [
    {
      command: 'node ../scripts/run-layout-e2e.mjs',
      url: 'http://127.0.0.1:18090/api/auth/config',
      timeout: 60000,
      reuseExistingServer: false,
      env: {
        BETWEEN_LAYOUT_VALIDATION_PORT: '18090',
        BETWEEN_LAYOUT_VALIDATION_JAR: process.env.BETWEEN_LAYOUT_VALIDATION_JAR ?? 'runtime/monitoring-validation-20261127/backend-9a3d128e/target/zhijian-api.jar',
      },
    },
    {
      command: `npm run preview -- --port 5184 --outDir "${stagedPath}"`,
      url: 'http://127.0.0.1:5184',
      timeout: 30000,
      reuseExistingServer: false,
      env: { BETWEEN_API_URL: 'http://127.0.0.1:18090' },
    },
  ],
})
