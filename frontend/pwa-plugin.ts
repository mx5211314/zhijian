import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'
import { readFile } from 'node:fs/promises'

/** 离线缓存是构建期白名单，不接受运行时追加私密资源。 */
export function writingPwa(): Plugin {
  return {
    name: 'between-writing-pwa',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      const dependencies = (seeds: string[]) => {
        const found = new Set<string>()
        const visit = (name: string) => {
          if (found.has(name)) return
          found.add(name)
          const entry = bundle[name]
          if (entry?.type !== 'chunk') return
          entry.imports.forEach(visit)
          const metadata = (entry as typeof entry & { viteMetadata?: { importedCss?: Set<string>; importedAssets?: Set<string> } }).viteMetadata
          metadata?.importedCss?.forEach(visit)
          metadata?.importedAssets?.forEach(visit)
        }
        seeds.forEach(visit)
        return [...found].filter(name => /[.](js|css|woff2?)$/.test(name)).map(name => '/' + name)
      }
      const chunks = Object.values(bundle).filter(entry => entry.type === 'chunk')
      const entryChunks = chunks.filter(entry => entry.isEntry).map(entry => entry.fileName)
      const shell = dependencies(entryChunks)
      const offlineEntries = chunks.filter(entry => Object.keys(entry.modules).some(id =>
        /[/]src[/](views[/]OfflineWritingView|components[/]ComposerModal)[.]vue$/.test(id.replaceAll('\\', '/')),
      )).map(entry => entry.fileName)
      const offline = dependencies(offlineEntries).filter(name => !shell.includes(name))
      const files = Object.keys(bundle).filter(
        (name) =>
          name === 'index.html' || (name.startsWith('assets/') && /[.](js|css|woff2?)$/.test(name)),
      )
      const hash = createHash('sha256')
      const template = await readFile(new URL('./pwa-worker.js', import.meta.url), 'utf8')
      hash.update(template)
      for (const name of files.sort()) {
        const entry = bundle[name]!
        hash.update(name).update(entry.type === 'chunk' ? entry.code : entry.source)
      }
      for (const name of [
        'monitoring.js',
        'startup.js',
        'manifest.webmanifest',
        'brand-mark.svg',
        'lakeside.svg',
        'favicon.svg',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/maskable-512.png',
        'icons/apple-touch-icon.png',
      ]) {
        hash.update(name).update(await readFile(new URL('./public/' + name, import.meta.url)))
      }
      const version = hash.digest('hex').slice(0, 20)
      const assets = ['/index.html', ...shell]
        .concat([
          '/monitoring.js',
          '/startup.js',
          '/manifest.webmanifest',
          '/brand-mark.svg',
          '/lakeside.svg',
          '/favicon.svg',
          '/icons/icon-192.png',
          '/icons/icon-512.png',
          '/icons/maskable-512.png',
          '/icons/apple-touch-icon.png',
        ])
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', version)
          .replace('__PRECACHE__', JSON.stringify(assets))
          .replace('__OFFLINE__', JSON.stringify(offline))
          .replace('__ASSETS__', JSON.stringify(files.filter(name => name.startsWith('assets/')).map(name => '/' + name))),
      })
    },
  }
}
