import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const snapshot = join(root, 'runtime', 'schema-comments-validation', Date.now().toString())
const backend = join(snapshot, 'backend')
mkdirSync(backend, { recursive: true })
mkdirSync(join(snapshot, 'docs'), { recursive: true })
cpSync(join(root, 'backend/pom.xml'), join(backend, 'pom.xml'))
cpSync(join(root, 'backend/src'), join(backend, 'src'), { recursive: true })
cpSync(join(root, 'docs/schema-dictionary.json'), join(snapshot, 'docs/schema-dictionary.json'))
const container = 'zhijian-schema-comments-' + randomBytes(4).toString('hex')
const password = randomBytes(24).toString('hex')
const envFile = join(snapshot, 'mysql-temporary.env')
writeFileSync(envFile, [
  'MYSQL_ROOT_PASSWORD=' + randomBytes(24).toString('hex'),
  'MYSQL_DATABASE=zhijian_test_db', 'MYSQL_USER=zhijian_test', 'MYSQL_PASSWORD=' + password,
].join(String.fromCharCode(10)), { mode: 0o600 })
const docker = args => {
  const result = spawnSync('docker', args, { encoding: 'utf8', windowsHide: true })
  if (result.status !== 0) throw new Error(result.stderr || 'Docker 操作失败')
  return result.stdout.trim()
}
let created = false
function cleanup() {
  if (created) {
    const stopped = spawnSync('docker', ['stop', '-t', '3', container], { windowsHide: true, stdio: 'ignore' })
    if (stopped.status !== 0) { console.error('临时容器未能自动停止：' + container); process.exitCode = 1 }
    created = false
  }
  rmSync(envFile, { force: true })
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { cleanup(); process.exit(1) })
try {
  const image = docker(['inspect', 'mysql', '--format', '{{.Image}}'])
  docker(['run', '-d', '--rm', '--name', container, '--env-file', envFile,
    '--tmpfs', '/var/lib/mysql:rw,nosuid,nodev,size=1g', '--publish', '127.0.0.1:13380:3306',
    image, '--innodb-buffer-pool-size=64M', '--skip-log-bin'])
  created = true
  rmSync(envFile, { force: true })
  console.log('注释验证仅使用一次性 MySQL 容器与源码快照；现有开发库和测试库不变。')
  let ready = false
  for (let attempt = 0; attempt < 55; attempt++) {
    const check = spawnSync('docker', ['exec', container, 'sh', '-c',
      'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -uzhijian_test zhijian_test_db -N -e "SELECT 1"'],
    { encoding: 'utf8', windowsHide: true })
    if (check.status === 0) { ready = true; break }
    await new Promise(done => setTimeout(done, 1000))
  }
  if (!ready) throw new Error('一次性 MySQL 未按时就绪')
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
  if (!env.JAVA_HOME || !existsSync(join(env.JAVA_HOME, 'bin/java.exe'))) {
    const jdks = join(homedir(), '.jdks')
    const jdk = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin/java.exe')))
    if (!jdk) throw new Error('需要 Java 21')
    env.JAVA_HOME = join(jdks, jdk)
  }
  env.BETWEEN_MYSQL_TEST = 'true'
  env.MYSQL_TEST_URL = 'jdbc:mysql://127.0.0.1:13380/zhijian_test_db?useUnicode=true&characterEncoding=utf8&serverTimezone=UTC&forceConnectionTimeZoneToSession=true&sslMode=DISABLED'
  env.MYSQL_TEST_USERNAME = 'zhijian_test'
  env.MYSQL_TEST_PASSWORD = password
  const wrapper = join(root, 'backend/mvnw.cmd')
  const args = ['-B', '-f', join(backend, 'pom.xml'), '-Dtest=SchemaCommentsMigrationTest', 'test']
  const quote = value => "'" + value.replaceAll("'", "''") + "'"
  const command = '& ' + [wrapper, ...args].map(quote).join(' ') + '; exit $LASTEXITCODE'
  const code = await new Promise((done, reject) => {
    const child = spawn('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')],
      { cwd: backend, env, windowsHide: true, stdio: 'inherit' })
    child.on('error', reject)
    child.on('close', value => done(value ?? 1))
  })
  if (code !== 0) throw new Error('数据库注释迁移测试未通过')
  console.log('H2 与真实 MySQL 注释升级测试通过。')
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  cleanup()
}
