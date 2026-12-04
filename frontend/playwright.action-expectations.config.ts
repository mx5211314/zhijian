import { defineConfig } from '@playwright/test'
import visual from './playwright.visual-refinement.config'

export default defineConfig({
  ...visual,
  metadata: { testedDist: process.env.BETWEEN_VISUAL_REFINEMENT_DIST, backendJar: process.env.BETWEEN_LAYOUT_VALIDATION_JAR },
  use: { ...visual.use, baseURL: 'http://127.0.0.1:5199' },
  webServer: (Array.isArray(visual.webServer) ? visual.webServer : [visual.webServer!]).map(server => ({
    ...server,
    command: server.command.replaceAll('5188', '5199'),
    url: server.url?.replaceAll('18105', '18119').replaceAll('5188', '5199'),
    env: { ...server.env, BETWEEN_LAYOUT_VALIDATION_PORT: '18119', BETWEEN_API_URL: 'http://127.0.0.1:18119' },
  })),
  testMatch: /(?:action-expectations|publish-preflight|focus-feedback)[.]spec[.]ts/,
  outputDir: '../runtime/ui-action-expectations-20261201/browser-results',
  reporter: [['list'], ['json', { outputFile: '../runtime/ui-action-expectations-20261201/browser-report.json' }]],
})
