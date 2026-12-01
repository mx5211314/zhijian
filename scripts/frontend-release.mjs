import { mkdir, readFile, rmdir, stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

export async function validateRelease(staged) {
  const manifest = JSON.parse(await readFile(resolve(staged, '.vite/manifest.json'), 'utf8'))
  for (const entry of Object.values(manifest)) {
    for (const name of [entry.file, ...(entry.css ?? []), ...(entry.assets ?? [])]) {
      const file = resolve(staged, name)
      if (!file.startsWith(resolve(staged) + sep) || !(await stat(file)).isFile())
        throw new Error('构建资源不完整：' + name)
    }
    for (const name of [...(entry.imports ?? []), ...(entry.dynamicImports ?? [])])
      if (!manifest[name]) throw new Error('构建模块依赖缺失：' + name)
  }
}

/** 构建可以并行，发布入口和 worker 必须在同一互斥区按版本完成。 */
export async function withPublicationLock(live, publish, timeout = 120000) {
  const lock = live + '.publish-lock'
  const started = Date.now()
  await mkdir(resolve(live, '..'), { recursive: true })
  while (true) {
    try { await mkdir(lock); break }
    catch (error) {
      if (error.code !== 'EEXIST') throw error
      if (Date.now() - started >= timeout)
        throw new Error('前端发布锁仍被占用，请检查发布进程：' + lock)
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  try { return await publish() }
  finally { await rmdir(lock) }
}
