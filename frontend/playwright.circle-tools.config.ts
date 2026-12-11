import { defineConfig } from '@playwright/test'
import reading from './playwright.reading.config'

export default defineConfig({
  ...reading,
  testMatch:
    /(?:circle-tools|circle-home-hierarchy|publish-preflight|interaction-design|interaction-followup|interaction-review2|interaction-review3|module-review)[.]spec[.]ts/,
  outputDir: '../runtime/circle-tools-20261207/browser-results',
  reporter: [
    ['list'],
    ['json', { outputFile: '../runtime/circle-tools-20261207/browser-report.json' }],
  ],
  webServer: Array.isArray(reading.webServer)
    ? reading.webServer.map((server, index) =>
        index === 0
          ? {
              ...server,
              env: {
                ...server.env,
                BETWEEN_LAYOUT_VALIDATION_JAR:
                  process.env.BETWEEN_CIRCLE_TOOLS_JAR ?? 'backend/target/zhijian-api.jar',
              },
            }
          : server,
      )
    : reading.webServer,
})
