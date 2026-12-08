import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readdir, readFile, writeFile, lstat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const run = promisify(execFile)
const readingPolish = process.argv.includes('--reading-polish')
const imageProfileRepair = process.argv.includes('--image-profile-repair') || readingPolish
const desktopClarity = process.argv.includes('--desktop-clarity') || imageProfileRepair
const packageName = readingPolish ? 'frontend-reading-polish-20261207' : imageProfileRepair ? 'frontend-image-profile-fix-20261207' : desktopClarity ? 'frontend-desktop-clarity-20261205' : 'frontend-navigation-update-20261203'
const directory = resolve(root, 'runtime/' + packageName)
const staging = resolve(directory, 'payload-' + randomUUID())
const filename = packageName + '.tar.gz'
const files = [
  'docs/announcement-history.json',
  'scripts/build-frontend.mjs',
  'scripts/frontend-release.mjs',
  'scripts/package-frontend-navigation.mjs',
  ...(imageProfileRepair ? ['docs/IMAGE-AND-PROFILE-TABS-20261207.md'] : []),
  ...(readingPolish ? ['docs/UI-READING-20261207.md'] : []),
  ...(desktopClarity ? [
    'docs/DESKTOP-CLARITY-20261205.md',
    'docs/DESKTOP-CLARITY-SYNC-20261205.md',
    'scripts/update-frontend-clarity.sh',
  ] : [
    'compose.frontend-build.yml',
    'docs/NAVIGATION-PERFORMANCE.md',
    'docs/FRONTEND-NAVIGATION-SYNC.md',
  ]),
]
const frontendFiles = [
  'Dockerfile', 'Dockerfile.dockerignore', '.dockerignore', '.prettierrc.json',
  'index.html', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts',
  'prepare-ocr-assets.mjs', 'pwa-plugin.ts', 'pwa-worker.js',
  'start-tunnel-server.mjs', 'tunnel-proxy.mjs',
]
files.push(...frontendFiles.map(name => 'frontend/' + name))
for (const entry of await readdir(resolve(root, 'frontend'), { withFileTypes: true })) {
  if (entry.isFile() && /^playwright(?:[.][a-z0-9-]+)*[.]config[.]ts$/.test(entry.name))
    files.push('frontend/' + entry.name)
}
async function collect(relative) {
  for (const entry of await readdir(resolve(root, relative), { withFileTypes: true })) {
    const name = relative + '/' + entry.name
    if (name === 'frontend/public/ocr/v7') continue
    if (entry.isSymbolicLink()) throw new Error('归档不接受符号链接：' + name)
    if (entry.isDirectory()) await collect(name)
    else if (entry.isFile()) files.push(name)
    else throw new Error('归档不接受特殊文件：' + name)
  }
}
for (const relative of ['frontend/src', 'frontend/tests', 'frontend/public', 'frontend/deploy'])
  await collect(relative)
await mkdir(staging, { recursive: true })
const manifest = []
for (const name of [...new Set(files)].sort()) {
  assert.ok(!name.startsWith('/') && !name.includes('..') && !name.includes('\\'))
  assert.ok(!/(^|\/)(node_modules|dist|runtime|data|uploads|test-results|playwright-report)(\/|$)/.test(name), name)
  assert.ok(!/(^|\/)\.env(?:[.]|$)|[.](?:log|tsbuildinfo|pyc)$/.test(name), name)
  assert.ok((await lstat(resolve(root, name))).isFile(), name)
  let data = await readFile(resolve(root, name))
  // 归档内脚本统一 LF，避免 Windows 换行破坏容器入口。
  if (name.endsWith('.sh') || name.endsWith('.py')) data = Buffer.from(data.toString('utf8').replaceAll('\r\n', '\n'))
  const target = resolve(staging, name)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, data)
  manifest.push({ path: name, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') })
}
const listingFile = resolve(directory, 'archive-files.txt')
await writeFile(listingFile, manifest.map(file => file.path).join('\n') + '\n')
const output = resolve(directory, filename)
await run('tar', ['-czf', output, '-C', staging, '-T', listingFile], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
const { stdout } = await run('tar', ['-tzf', output], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
assert.deepEqual(stdout.trim().split(/\r?\n/).sort(), manifest.map(file => file.path).sort())
const archive = await readFile(output)
const sha256 = createHash('sha256').update(archive).digest('hex')
await writeFile(resolve(directory, filename.replace('.tar.gz', '.sha256')), sha256 + '  ' + filename + '\n')
await writeFile(resolve(directory, 'files.json'), JSON.stringify(manifest, null, 2) + '\n')
await writeFile(resolve(directory, 'package-result.json'), JSON.stringify({
  filename, sha256, bytes: archive.length, files: manifest.length,
  dateBasis: (imageProfileRepair ? '2026-12-07' : desktopClarity ? '2026-12-05' : '2026-12-03') + ' Asia/Shanghai client context',
  scope: '当前前端工作区快照；不含后端和运行数据',
}, null, 2) + '\n')
if (desktopClarity) {
  for (const [source, target] of [
    ['scripts/update-frontend-clarity.sh', 'update-frontend-clarity.sh'],
    [readingPolish ? 'docs/UI-READING-20261207.md' : imageProfileRepair ? 'docs/IMAGE-AND-PROFILE-TABS-20261207.md' : 'docs/DESKTOP-CLARITY-SYNC-20261205.md', 'README.md'],
  ]) {
    await writeFile(resolve(directory, target), (await readFile(resolve(root, source), 'utf8')).replaceAll('\r\n', '\n'))
  }
}
console.log(JSON.stringify({ output, sha256, bytes: archive.length, files: manifest.length }))
