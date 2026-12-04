import { defineConfig } from '@playwright/test'
import visual from './playwright.visual-refinement.config'

export default defineConfig({
  ...visual,
  testMatch: /(?:hierarchy-refinement|circle-home-hierarchy|visual-refinement|accessibility|publish-flow|interface-refinement)[.]spec[.]ts/,
  outputDir: '../runtime/ui-hierarchy-20261201/browser-results',
  reporter: [['list'], ['json', { outputFile: '../runtime/ui-hierarchy-20261201/browser-report.json' }]],
})
