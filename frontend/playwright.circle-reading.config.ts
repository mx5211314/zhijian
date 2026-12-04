import { defineConfig } from '@playwright/test'
import hierarchy from './playwright.hierarchy.config'

const testedDist = process.env.BETWEEN_VISUAL_REFINEMENT_DIST
if (!testedDist) throw new Error('请显式指定 BETWEEN_VISUAL_REFINEMENT_DIST 固定受测构建')

export default defineConfig({
  ...hierarchy,
  metadata: { testedDist, backendJar: process.env.BETWEEN_LAYOUT_VALIDATION_JAR ?? 'runtime/ui-comprehensive-refinement/backend-current-20261130/target/zhijian-api.jar' },
  outputDir: '../runtime/ui-circle-reading-20261201/browser-results',
  reporter: [['list'], ['json', { outputFile: '../runtime/ui-circle-reading-20261201/browser-report.json' }]],
})
