import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { writingPwa } from './pwa-plugin.ts'

export default defineConfig({
  plugins: [vue(), tailwindcss(), writingPwa()],
  cacheDir: process.env.BETWEEN_VITE_CACHE_DIR ?? 'node_modules/.vite',
  build: { manifest: true },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.BETWEEN_API_URL ?? 'http://127.0.0.1:18082',
        changeOrigin: true,
      },
    },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})
