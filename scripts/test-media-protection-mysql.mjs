import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const snapshot = join(root, 'runtime/media-protection-validation-20261127', 'mysql-backend-' + Date.now())
mkdirSync(snapshot, { recursive: true })
cpSync(join(root, 'backend/pom.xml'), join(snapshot, 'pom.xml'))
cpSync(join(root, 'backend/src'), join(snapshot, 'src'), { recursive: true })
const container = 'zhijian-media-protection-' + randomBytes(4).toString('hex')
const password = randomBytes(24).toString('hex')
const dockerEnv = { ...process.env, MYSQL_ROOT_PASSWORD: randomBytes(24).toString('hex'),
  MYSQL_DATABASE: 'zhijian_test_db', MYSQL_USER: 'zhijian_test', MYSQL_PASSWORD: password }
const docker = args => {
  const result = spawnSync('docker', args, { encoding: 'utf8', windowsHide: true, env: dockerEnv })
  if (result.status !== 0) throw new Error(result.stderr || 'Docker 操作失败')
  return result.stdout.trim()
}
let created = false
function cleanup() {
  if (created) {
    spawnSync('docker', ['stop', '-t', '3', container], { windowsHide: true, stdio: 'ignore' })
    created = false
  }
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { cleanup(); process.exit(1) })
try {
  const image = docker(['inspect', 'mysql', '--format', '{{.Image}}'])
  // 临时凭据只通过子进程环境传递，不落文件、不出现在命令行。
  docker(['run', '-d', '--rm', '--name', container,
    '--env', 'MYSQL_ROOT_PASSWORD', '--env', 'MYSQL_DATABASE', '--env', 'MYSQL_USER', '--env', 'MYSQL_PASSWORD',
    '--tmpfs', '/var/lib/mysql:rw,nosuid,nodev,size=1g', '--publish', '127.0.0.1::3306', image,
    '--innodb-buffer-pool-size=64M', '--skip-log-bin'])
  created = true
  const port = docker(['port', container, '3306/tcp']).match(/127[.]0[.]0[.]1:(\d+)/)?.[1]
  if (!port) throw new Error('临时 MySQL 端口无效')
  console.log('独立 MySQL 已启动，仅使用临时数据库和动态本机端口。')
  let ready = false
  for (let attempt = 0; attempt < 60; attempt++) {
    const check = spawnSync('docker', ['exec', container, 'sh', '-c',
      'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -uzhijian_test zhijian_test_db -N -e "SELECT 1"'],
      { encoding: 'utf8', windowsHide: true })
    if (check.status === 0) { ready = true; break }
    await new Promise(done => setTimeout(done, 1000))
  }
  if (!ready) throw new Error('独立 MySQL 未按时就绪')
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_|REGISTRATION_)/.test(key)) delete env[key]
  const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
  if (!env.JAVA_HOME || !existsSync(join(env.JAVA_HOME, 'bin', javaName))) {
    const jdks = join(homedir(), '.jdks')
    const jdk = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin', javaName)))
    if (!jdk) throw new Error('需要 Java 21')
    env.JAVA_HOME = join(jdks, jdk)
  }
  const pathKey = Object.keys(env).find(key => key.toLowerCase() === 'path') ?? 'PATH'
  env[pathKey] = join(env.JAVA_HOME, 'bin') + (process.platform === 'win32' ? ';' : ':') + (env[pathKey] ?? '')
  Object.assign(env, { BETWEEN_MYSQL_TEST: 'true', MYSQL_TEST_USERNAME: 'zhijian_test', MYSQL_TEST_PASSWORD: password,
    MYSQL_TEST_URL: 'jdbc:mysql://127.0.0.1:' + port + '/zhijian_test_db?useUnicode=true&characterEncoding=utf8&serverTimezone=UTC&forceConnectionTimeZoneToSession=true&sslMode=DISABLED' })
  const wrapper = join(root, 'backend', process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw')
  const args = ['-B', '-q', '-f', join(snapshot, 'pom.xml'),
    '-Dtest=MySqlMediaAccessProtectionTest,MySqlMediaUploadTransactionTest,MySqlRuntimeReadinessTest,MySqlSharedItemsTest', 'test']
  console.log('运行媒体权限、元数据、跨入口配额、事务回滚和并发测试。')
  const exitCode = await new Promise((done, reject) => {
    const quote = value => "'" + value.replaceAll("'", "''") + "'"
    const command = '& ' + [wrapper, ...args].map(quote).join(' ') + '; exit $LASTEXITCODE'
    const child = process.platform === 'win32'
      ? spawn('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')],
          { cwd: root, env, windowsHide: true, stdio: 'inherit' })
      : spawn(wrapper, args, { cwd: root, env, stdio: 'inherit' })
    child.on('error', reject); child.on('close', code => done(code ?? 1))
  })
  if (exitCode !== 0) throw new Error('MySQL 媒体保护测试未通过，请查看验证日志')
  const directory = join(snapshot, 'target/surefire-reports')
  for (const name of readdirSync(directory).filter(name => name.startsWith('TEST-') && name.endsWith('.xml'))) {
    const xml = readFileSync(join(directory, name), 'utf8')
    console.log(xml.match(/<testsuite [^>]*>/)?.[0].replace(/time="[^"]*"/g, '') ?? name)
  }
  console.log('MYSQL_MEDIA_SNAPSHOT=' + snapshot)
} catch (error) {
  console.error(error instanceof Error ? error.message : error); process.exitCode = 1
} finally {
  cleanup(); console.log('独立 MySQL 已停止并自动移除，开发服务未改动。')
}
