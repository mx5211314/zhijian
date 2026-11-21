import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { resolve, dirname, sep, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { Writable } from 'node:stream'
import { createGunzip, createGzip } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envFile = resolve(root, '.env.mysql.local')
const directory = resolve(root, 'runtime/local-snapshots')
const env = {}
for (const line of (await readFile(envFile, 'utf8')).split(/\r?\n/)) {
  if (!line || line.trimStart().startsWith('#')) continue
  const index = line.indexOf('=')
  if (index < 1) throw new Error('本地 MySQL 配置格式无效')
  env[line.slice(0, index)] = line.slice(index + 1)
}
if (!/^jdbc:mysql:\/\/127\.0\.0\.1:3306\/zhijian_db\?/.test(env.DB_URL || '') || env.DB_MIGRATION_USERNAME !== 'zhijian_migrate' || !env.DB_MIGRATION_PASSWORD) throw new Error('数据库白名单或迁移账号校验失败')
await mkdir(directory, { recursive: true })
const output = resolve(directory, new Date().toISOString().replaceAll(':', '-') + '-v12')
await mkdir(output, { recursive: false, mode: 0o700 })

function docker(args, password, destination) {
  const child = spawn('docker', args, { cwd: root, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  child.stderr.resume()
  const result = (async () => {
    if (destination) await pipeline(child.stdout, createGzip({ level: 6 }), createWriteStream(destination, { flags: 'wx', mode: 0o600 }))
    else {
      let value = ''
      for await (const chunk of child.stdout) { value += chunk.toString('utf8'); if (value.length > 8192) throw new Error('数据库探针输出超出限制') }
      return value.trim()
    }
  })()
  if (password !== null) child.stdin.end(password + '\n')
  else child.stdin.end()
  return Promise.all([result, new Promise((resolveExit, reject) => {
    child.on('error', reject)
    child.on('close', code => code === 0 ? resolveExit() : reject(new Error('MySQL 备份失败，退出码 ' + code)))
  })]).then(([value]) => value)
}

const before = spawn('docker', ['inspect', '--format', '{{.Id}} {{.State.StartedAt}}', 'mysql'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
let container = ''; for await (const chunk of before.stdout) container += chunk.toString('utf8')
await new Promise((resolveExit, reject) => { before.on('error', reject); before.on('close', code => code === 0 ? resolveExit() : reject(new Error('无法确认本地 MySQL 容器'))) })
if (!container.trim()) throw new Error('找不到现有 mysql 容器，未对主库执行操作')
const password = env.DB_MIGRATION_PASSWORD
const sql = 'MYSQL_PWD="$(cat)"; export MYSQL_PWD; exec mysqldump -h 127.0.0.1 -u zhijian_migrate --single-transaction --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --routines --triggers zhijian_db'
await docker(['exec', '-i', 'mysql', 'sh', '-c', 'IFS= read -r p; MYSQL_PWD="$p"; export MYSQL_PWD; exec mysqldump -h 127.0.0.1 -u zhijian_migrate --single-transaction --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --routines --triggers zhijian_db'], password, resolve(output, 'zhijian_db.sql.gz'))
const mediaRoot = resolve(root, 'backend/data/uploads')
const mediaArchive = resolve(output, 'uploads.tar.gz')
const relativeMedia = relative(root, mediaRoot)
if (relativeMedia.startsWith('..' + sep) || relativeMedia === '..') throw new Error('媒体备份目标目录超出项目边界')
const tar = spawn('tar', ['-czf', mediaArchive, '-C', root, relativeMedia.replaceAll('\\', '/')], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] })
await new Promise((resolveExit, reject) => { tar.on('error', reject); tar.on('close', code => code === 0 ? resolveExit() : reject(new Error('私有图片归档失败'))) })
async function fileInfo(name) {
  const path = resolve(output, name), hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return { name, bytes: (await stat(path)).size, sha256: hash.digest('hex') }
}
for (const name of ['zhijian_db.sql.gz', 'uploads.tar.gz']) {
  await pipeline(createReadStream(resolve(output, name)), createGunzip(), new Writable({ write(_chunk, _encoding, callback) { callback() } }))
}
const version = await docker(['exec', '-i', 'mysql', 'sh', '-c', 'IFS= read -r p; MYSQL_PWD="$p"; export MYSQL_PWD; exec mysql -h 127.0.0.1 -u zhijian_migrate -N -e "$1" zhijian_db', 'probe', 'SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1'], password, null)
const manifest = { format: 1, database: 'zhijian_db', createdAt: new Date().toISOString(), sourceContainer: container.trim(), flywayVersion: version, files: [await fileInfo('zhijian_db.sql.gz'), await fileInfo('uploads.tar.gz')] }
await writeFile(resolve(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
const after = spawn('docker', ['inspect', '--format', '{{.Id}} {{.State.StartedAt}}', 'mysql'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
let afterContainer = ''; for await (const chunk of after.stdout) afterContainer += chunk.toString('utf8')
await new Promise((resolveExit, reject) => { after.on('error', reject); after.on('close', code => code === 0 ? resolveExit() : reject(new Error('无法复核本地 MySQL 容器'))) })
if (container.trim() !== afterContainer.trim()) throw new Error('MySQL 容器运行状态在备份期间改变，请人工复核')
console.log('本机项目数据库和私有图片快照已完成：runtime/local-snapshots/' + relative(directory, output).replaceAll('\\', '/'))
