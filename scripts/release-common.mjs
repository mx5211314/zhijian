import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export function options(argv) {
  const result = {}
  for (let index = 0; index < argv.length; index += 2) {
    if (!['--project', '--env-file', '--output', '--backup'].includes(argv[index]) || !argv[index + 1]) throw new Error('请使用 --project / --env-file / --output / --backup 参数')
    result[argv[index].slice(2)] = argv[index + 1]
  }
  if (!/^between-[a-z0-9-]{3,45}$/.test(result.project || '')) throw new Error('请明确指定 between- 开头的独立 Compose 项目')
  return { ...result, envFile: resolve(result['env-file'] || '.env') }
}

// 命令数组直接传递，避免 shell 展开密码、空格或用户路径。
export function processFor(command, args, input = 'ignore') {
  return spawn(command, args, { cwd: root, windowsHide: true, stdio: [input, 'pipe', 'pipe'] })
}
export async function capture(child, maxBytes = 2 * 1024 * 1024) {
  const chunks = []
  let length = 0
  child.stdout.on('data', chunk => { length += chunk.length; if (length <= maxBytes) chunks.push(chunk); else child.kill() })
  // 不输出可能包含环境值或 SQL 的详细错误。
  child.stderr.resume()
  await completed(child)
  if (length > maxBytes) throw new Error('部署工具输出超出上限')
  return Buffer.concat(chunks).toString('utf8').trim()
}
function completed(child) {
  return new Promise((done, fail) => { child.on('error', fail); child.on('close', code => code === 0 ? done() : fail(new Error('部署工具执行失败，退出码 ' + code))) })
}
export function compose(options, args, input = 'ignore') {
  return processFor('docker', ['compose', '--env-file', options.envFile, '-p', options.project,
    '-f', resolve(root, 'compose.yml'), ...args], input)
}
export const run = (options, args) => capture(compose(options, args))
export async function verifyProject(options) {
  const id = await run(options, ['ps', '-q', 'database'])
  if (!id || id.includes('\n')) throw new Error('目标项目必须有且只有一个正在运行的独立数据库容器')
  const label = await capture(processFor('docker', ['inspect', '--format', '{{index .Config.Labels "com.docker.compose.project"}}', id]))
  if (label !== options.project) throw new Error('容器项目标签不符，拒绝操作')
}
export const mysql = (options, sql) => run(options, ['exec', '-T', 'database', 'sh', '-c',
  'MYSQL_PWD="$DB_MIGRATION_PASSWORD" exec mysql -uzhijian_migrate --database=zhijian_db --batch --skip-column-names -e "$1"', 'sql', sql])
export async function hashFile(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}
export async function pipeOut(child, destination, transform) {
  child.stderr.resume()
  await Promise.all([pipeline(child.stdout, ...(transform ? [transform] : []), createWriteStream(destination, { flags: 'wx', mode: 0o600 })), completed(child)])
}
export async function pipeIn(path, child, transform) {
  await Promise.all([pipeline(createReadStream(path), ...(transform ? [transform] : []), child.stdin), capture(child)])
}
export async function readEnv(path) {
  const result = {}
  for (const line of (await readFile(path, 'utf8')).split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue
    const position = line.indexOf('=')
    if (position <= 0) throw new Error('部署配置格式错误')
    result[line.slice(0, position)] = line.slice(position + 1)
  }
  return result
}
export async function waitReady(options, timeout = 120000) {
  const env = await readEnv(options.envFile)
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try { if ((await fetch('http://127.0.0.1:' + env.HTTP_PORT + '/api/health/ready', { signal: AbortSignal.timeout(3000) })).ok) return }
    catch { /* 启动阶段允许短暂拒绝连接。 */ }
    await new Promise(done => setTimeout(done, 1000))
  }
  throw new Error('部署环境未能按时就绪，请在本机检查对应容器日志')
}
export async function verifyBackup(directory) {
  const manifest = JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8'))
  if (manifest.format !== 1 || manifest.database !== 'zhijian_db' || !Array.isArray(manifest.files) || manifest.files.length !== 2) throw new Error('备份清单格式不支持')
  for (const name of ['database.sql.gz', 'media.tar.gz']) {
    const entry = manifest.files.find(file => file.name === name)
    const path = resolve(directory, name)
    if (!entry || (await stat(path)).size !== entry.bytes || await hashFile(path) !== entry.sha256) throw new Error('备份完整性检查失败：' + name)
  }
  return manifest
}
