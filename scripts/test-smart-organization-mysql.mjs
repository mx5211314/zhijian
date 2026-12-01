import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const runtime = join(root, 'runtime/smart-organization')
const source = resolve(root, process.env.BETWEEN_SMART_BACKEND_SOURCE ?? 'backend')
const snapshot = join(runtime, 'mysql-backend-' + Date.now())
mkdirSync(snapshot, { recursive: true })
cpSync(join(source, 'src'), join(snapshot, 'src'), { recursive: true })
// 固定源码与测试范围，避免并行编译修改共享 target；所有主代码仍正常参与编译。
const testClasses = ['SmartSearchIntegrationTest', 'MySqlSmartSearchTest', 'ContentOrganizationIntegrationTest', 'MySqlContentOrganizationTest']
const compiler = '<plugin><groupId>org.apache.maven.plugins</groupId><artifactId>maven-compiler-plugin</artifactId><configuration><testIncludes>' +
  testClasses.map(name => '<testInclude>**/' + name + '.java</testInclude>').join('') + '</testIncludes></configuration></plugin>'
const pom = readFileSync(join(source, 'pom.xml'), 'utf8').replace('<plugins>', '<plugins>' + compiler)
writeFileSync(join(snapshot, 'pom.xml'), pom)
const password = randomBytes(24).toString('hex')
const container = 'zhijian-smart-' + randomBytes(4).toString('hex')
const envFile = join(runtime, 'mysql-smart-' + randomBytes(4).toString('hex') + '.env')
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
  if (created) { spawnSync('docker', ['stop', '-t', '3', container], { windowsHide: true, stdio: 'ignore' }); created = false }
  rmSync(envFile, { force: true })
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { cleanup(); process.exit(1) })
try {
  const image = docker(['inspect', 'mysql', '--format', '{{.Image}}'])
  docker(['run', '-d', '--rm', '--name', container, '--env-file', envFile,
    '--tmpfs', '/var/lib/mysql:rw,nosuid,nodev,size=1g', '--publish', '127.0.0.1:13481:3306',
    image, '--innodb-buffer-pool-size=64M', '--skip-log-bin'])
  created = true
  rmSync(envFile, { force: true })
  console.log('独立 MySQL 已启动，固定源码：' + snapshot)
  let ready = false
  for (let attempt = 0; attempt < 55; attempt++) {
    const check = spawnSync('docker', ['exec', container, 'sh', '-c', 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -uzhijian_test zhijian_test_db -N -e "SELECT 1"'], { encoding: 'utf8', windowsHide: true })
    if (check.status === 0) { ready = true; break }
    await new Promise(done => setTimeout(done, 1000))
  }
  if (!ready) throw new Error('独立 MySQL 未按时就绪')
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
  const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
  if (!env.JAVA_HOME || !existsSync(join(env.JAVA_HOME, 'bin', javaName))) {
    const jdks = join(homedir(), '.jdks')
    const jdk = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin', javaName)))
    if (!jdk) throw new Error('需要 Java 21')
    env.JAVA_HOME = join(jdks, jdk)
  }
  const pathKey = Object.keys(env).find(key => key.toLowerCase() === 'path') ?? 'PATH'
  env[pathKey] = join(env.JAVA_HOME, 'bin') + (process.platform === 'win32' ? ';' : ':') + (env[pathKey] ?? '')
  env.BETWEEN_MYSQL_TEST = 'true'
  env.MYSQL_TEST_URL = 'jdbc:mysql://127.0.0.1:13481/zhijian_test_db?useUnicode=true&characterEncoding=utf8&serverTimezone=UTC&forceConnectionTimeZoneToSession=true&sslMode=DISABLED'
  env.MYSQL_TEST_USERNAME = 'zhijian_test'
  env.MYSQL_TEST_PASSWORD = password
  const wrapper = join(root, 'backend', process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw')
  const args = ['-o', '-B', '-q', '-f', join(snapshot, 'pom.xml'), '-Dtest=MySqlSmartSearchTest,MySqlContentOrganizationTest', 'test']
  const exitCode = await new Promise((done, reject) => {
    const quote = value => "'" + value.replaceAll("'", "''") + "'"
    const command = '& ' + [wrapper, ...args].map(quote).join(' ') + '; exit $LASTEXITCODE'
    const child = process.platform === 'win32'
      ? spawn('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], { cwd: root, env, windowsHide: true, stdio: 'inherit' })
      : spawn(wrapper, args, { cwd: root, env, stdio: 'inherit' })
    child.on('error', reject)
    child.on('close', code => done(code ?? 1))
  })
  if (exitCode !== 0) throw new Error('MySQL 智能整理测试未通过，请查看验证日志')
  const reports = readdirSync(join(snapshot, 'target/surefire-reports')).filter(name => name.startsWith('TEST-') && name.endsWith('.xml'))
  for (const name of reports) {
    const xml = readFileSync(join(snapshot, 'target/surefire-reports', name), 'utf8')
    const suite = xml.match(/<testsuite [^>]*>/)?.[0] ?? name
    console.log(suite.replace(/time="[^"]*"/g, ''))
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  cleanup()
  console.log('独立 MySQL 容器和临时凭据已清理。')
}
