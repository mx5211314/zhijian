import { createHash, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptPath = fileURLToPath(import.meta.url)
const defaultRoot = resolve(dirname(scriptPath), '..')

async function files(path) {
  const info = await stat(path).catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (!info) return []
  if (info.isFile()) return [path]
  const result = []
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('构建输入不能使用符号链接：' + entry.name)
    result.push(...await files(resolve(path, entry.name)))
  }
  return result
}

async function sourceFiles(root, kind) {
  const base = resolve(root, kind)
  const roots = kind === 'backend'
    ? ['src', '.mvn', 'pom.xml', 'mvnw', 'mvnw.cmd']
    : ['src', 'public', 'tests']
  if (kind === 'frontend') {
    for (const entry of await readdir(base, { withFileTypes: true })) {
      if (entry.isFile() && !entry.name.endsWith('.tsbuildinfo')) roots.push(entry.name)
    }
  }
  const inputs = (await Promise.all(roots.map((path) => files(resolve(base, path))))).flat()
  inputs.push(scriptPath)
  if (kind === 'frontend') inputs.push(resolve(root, 'scripts/build-frontend.mjs'))
  if (kind === 'frontend') {
    const release = resolve(root, 'scripts/frontend-release.mjs')
    if (await stat(release).catch(() => null)) inputs.push(release)
  }
  return [...new Set(inputs)].sort()
}

async function digest(paths, root, context = '') {
  const hash = createHash('sha256').update(context + '\0')
  for (const path of paths) {
    hash.update(relative(root, path).replaceAll('\\', '/') + '\0')
    hash.update(await readFile(path))
    hash.update('\0')
  }
  return hash.digest('hex')
}

async function sourceDigest(root, kind) {
  const context = JSON.stringify({
    schema: 1, kind, node: process.version,
    javaHome: kind === 'backend' ? process.env.JAVA_HOME : undefined,
    env: kind === 'frontend'
      ? Object.entries(process.env).filter(([key]) => key.startsWith('VITE_') || key === 'NODE_ENV').sort()
      : undefined,
  })
  return digest(await sourceFiles(root, kind), root, context)
}

async function artifactDigest(root, kind) {
  const required = resolve(root, kind === 'backend' ? 'backend/target/zhijian-api.jar' : 'frontend/dist/index.html')
  const info = await stat(required).catch(() => null)
  if (!info?.isFile() || info.size === 0) return null
  return digest(kind === 'backend' ? [required] : (await files(resolve(root, 'frontend/dist'))).sort(), root)
}

async function runBuild(root, kind) {
  const command = kind === 'backend'
    ? '"' + resolve(root, 'backend/mvnw.cmd') + '" -B -DskipTests clean package'
    : 'npm.cmd run build'
  await new Promise((done, fail) => {
    // Windows 的 cmd 文件通过同一个 cmd.exe 调用，保留带空格的路径。
    const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', '"' + command + '"'], {
      cwd: resolve(root, kind), stdio: 'inherit', windowsHide: true, windowsVerbatimArguments: true,
    })
    child.once('error', fail)
    child.once('exit', (code) => code === 0 ? done() : fail(new Error((kind === 'backend' ? '后端' : '前端') + '构建失败，请查看上面的错误。')))
  })
}

export async function ensureBuild({ root = defaultRoot, kind, rebuild = false, skipBuild = false, build = runBuild, log = console.log }) {
  if (!['backend', 'frontend'].includes(kind)) throw new Error('构建类型必须为 backend 或 frontend')
  if (rebuild && skipBuild) throw new Error('Rebuild 和 SkipBuild 不能同时使用。')
  const started = performance.now()
  const label = kind === 'backend' ? '后端' : '前端'
  const cachePath = resolve(root, 'runtime/startup-builds', kind + '.json')
  const before = await sourceDigest(root, kind)
  const artifact = await artifactDigest(root, kind)
  const cached = await readFile(cachePath, 'utf8').then(JSON.parse).catch(() => null)
  if (skipBuild && artifact) {
    log(label + '：按 SkipBuild 使用现有产物（未校验源码是否对应）。')
    return { built: false, skipped: true }
  }
  if (!rebuild && cached?.source === before && artifact && cached.artifact === artifact) {
    log(label + '：源码与产物校验一致，跳过重复构建。')
    return { built: false, skipped: false }
  }
  log(label + '：' + (rebuild ? '按 Rebuild 强制重建。' : '源码或产物有变化，开始构建；详细进度如下。'))
  await build(root, kind)
  const after = await sourceDigest(root, kind)
  if (before !== after) throw new Error(label + '源码在构建期间发生变化，请保存修改后重试；本次不记录构建缓存。')
  const output = await artifactDigest(root, kind)
  if (!output) throw new Error(label + '构建没有生成有效产物。')
  await mkdir(dirname(cachePath), { recursive: true })
  const temporary = cachePath + '.' + randomUUID() + '.tmp'
  await writeFile(temporary, JSON.stringify({ source: after, artifact: output }) + '\n')
  await rename(temporary, cachePath)
  log(label + '：构建与校验完成，耗时 ' + ((performance.now() - started) / 1000).toFixed(1) + ' 秒。')
  return { built: true, skipped: false }
}

if (process.argv[1] && resolve(process.argv[1]) === scriptPath) {
  try {
    await ensureBuild({ kind: process.argv[2], rebuild: process.argv.includes('--rebuild'), skipBuild: process.argv.includes('--skip-build') })
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
