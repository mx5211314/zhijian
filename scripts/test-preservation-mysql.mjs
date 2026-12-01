import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const runtime = join(root, 'runtime/preservation-validation')
const backend = resolve(root, process.env.PRESERVATION_MYSQL_BACKEND ?? 'backend')
const container = 'zhijian-preservation-' + randomBytes(4).toString('hex')
const envFile = join(runtime, container + '.env')
const password = randomBytes(24).toString('hex')
mkdirSync(runtime, { recursive: true })
let created = false
function docker(args) {
  const result = spawnSync('docker', args, { encoding: 'utf8', windowsHide: true })
  if (result.status !== 0) throw new Error(result.stderr || 'Docker 操作失败')
  return result.stdout.trim()
}
function cleanup() {
  if (created) { spawnSync('docker', ['stop', '-t', '3', container], { windowsHide: true, stdio: 'ignore' }); created = false }
  rmSync(envFile, { force: true })
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { cleanup(); process.exit(1) })
try {
  const image = docker(['inspect', 'mysql', '--format', '{{.Image}}'])
  writeFileSync(envFile, ['MYSQL_ROOT_PASSWORD=' + randomBytes(24).toString('hex'), 'MYSQL_DATABASE=zhijian_test_db', 'MYSQL_USER=zhijian_test', 'MYSQL_PASSWORD=' + password].join('\n'), { mode: 0o600 })
  docker(['run', '-d', '--rm', '--name', container, '--env-file', envFile, '--tmpfs', '/var/lib/mysql:rw,nosuid,nodev,size=1g', '--publish', '127.0.0.1::3306', image, '--innodb-buffer-pool-size=64M', '--skip-log-bin'])
  created = true
  rmSync(envFile, { force: true })
  const port = Number(docker(['port', container, '3306/tcp']).split(':').at(-1))
  if (!Number.isSafeInteger(port) || port < 1024) throw new Error('临时 MySQL 端口无效')
  console.log('独立 MySQL 正在初始化，使用临时内存库与专用测试账号。')
  let ready = false
  for (let attempt = 0; attempt < 60; attempt++) {
    const check = spawnSync('docker', ['exec', container, 'sh', '-c', 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -uzhijian_test zhijian_test_db -N -e "SELECT 1"'], { encoding: 'utf8', windowsHide: true })
    if (check.status === 0) { ready = true; break }
    await new Promise(done => setTimeout(done, 1000))
  }
  if (!ready) throw new Error('独立 MySQL 未按时就绪')
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
  const executable = process.platform === 'win32' ? 'java.exe' : 'java'
  if (!env.JAVA_HOME || !existsSync(join(env.JAVA_HOME, 'bin', executable))) {
    const jdks = join(homedir(), '.jdks')
    const found = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin', executable)))
    if (!found) throw new Error('需要 Java 21')
    env.JAVA_HOME = join(jdks, found)
  }
  env.BETWEEN_MYSQL_TEST = 'true'
  env.MYSQL_TEST_URL = 'jdbc:mysql://127.0.0.1:' + port + '/zhijian_test_db?useUnicode=true&characterEncoding=utf8&serverTimezone=UTC&forceConnectionTimeZoneToSession=true&sslMode=DISABLED'
  env.MYSQL_TEST_USERNAME = 'zhijian_test'
  env.MYSQL_TEST_PASSWORD = password
  const wrapper = join(root, 'backend', process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw')
  async function runMaven(selected) {
    const args = ['-B', '-f', join(backend, 'pom.xml'), '-Dtest=' + selected, 'test']
    const quote = value => "'" + value.replaceAll("'", "''") + "'"
    const command = '& ' + [wrapper, ...args].map(quote).join(' ') + '; exit $LASTEXITCODE'
    return await new Promise((done, reject) => {
      const child = process.platform === 'win32'
        ? spawn('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], { cwd: backend, env, windowsHide: true, stdio: 'inherit' })
        : spawn(wrapper, args, { cwd: backend, env, stdio: 'inherit' })
      child.on('error', reject); child.on('close', code => done(code ?? 1))
    })
  }
  if (await runMaven('HelpCenterMigrationTest#mysqlUpgradePreservesOldFeedbackMessagesAndAnnouncements') !== 0) throw new Error('帮助中心 MySQL 增量升级测试失败')
  if (await runMaven('PreservationMigrationTest#mysqlExistingAccountAndRecordsSurviveIncrementalUpgrade') !== 0) throw new Error('长期保存 MySQL 增量升级测试失败')
  if (await runMaven('MySqlPreservationTest,MySqlPreservationConcurrencyTest,MySqlHelpCenterTest,MySqlFeedbackTest,MySqlAnnouncementTest,MySqlDatabaseGuardTest') !== 0) throw new Error('长期保存与帮助中心 MySQL 接口及权限测试失败')
  console.log('长期保存及帮助中心 MySQL 升级、并发、反馈、公告与权限测试已通过。')
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  cleanup()
  console.log('临时 MySQL 容器与凭据已清理。')
}
