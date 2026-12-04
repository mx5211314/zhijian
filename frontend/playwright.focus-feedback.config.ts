import { defineConfig } from '@playwright/test'
import visual from './playwright.visual-refinement.config'

export default defineConfig({
  ...visual,
  use: { ...visual.use, baseURL: 'http://127.0.0.1:5193' },
  webServer: (Array.isArray(visual.webServer) ? visual.webServer : [visual.webServer!]).map(server => ({
    ...server,
    command: server.command.replaceAll('5188', '5193'),
    url: server.url?.replaceAll('18105', '18113').replaceAll('5188', '5193'),
    env: { ...server.env, BETWEEN_LAYOUT_VALIDATION_PORT: '18113', BETWEEN_API_URL: 'http://127.0.0.1:18113' },
  })),
  testMatch: /(?:focus-feedback|hierarchy-refinement|interface-refinement|accessibility|accessibility-dismiss)[.]spec[.]ts/,
  outputDir: '../runtime/ui-focus-feedback-20261201/browser-results',
  reporter: [['list'], ['json', { outputFile: '../runtime/ui-focus-feedback-20261201/browser-report.json' }]],
})
