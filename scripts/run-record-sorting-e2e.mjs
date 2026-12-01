import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(root, process.env.BETWEEN_SORTING_BACKEND_SOURCE ?? 'backend')
const report = readFileSync(join(source, 'target/surefire-reports/TEST-cn.between.RecordSortingIntegrationTest.xml'), 'utf8')
const encoded = report.match(/<property name="java[.]class[.]path" value="([^"]+)"/)?.[1]
if (!encoded) throw new Error('请先运行 RecordSortingIntegrationTest，浏览器验证需要对应的已编译产物。')
const classpath = encoded.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
const env = { ...process.env }
for (const key of Object.keys(env))
  if (/^(SMTP_|EMAIL_|SPRING_|DB_|MYSQL_|BETWEEN_)/.test(key)) delete env[key]
const runtime = join(root, 'runtime/record-sorting-validation-20261127/e2e')
await mkdir(runtime, { recursive: true })
const binary = process.platform === 'win32' ? 'java.exe' : 'java'
const jdks = join(homedir(), '.jdks')
const jdk = process.env.JAVA_HOME ?? (existsSync(jdks) ? readdirSync(jdks).map(name => join(jdks, name)).find(path => path.includes('21') && existsSync(join(path, 'bin', binary))) : undefined)
const java = jdk ? join(jdk, 'bin', binary) : binary
const child = spawn(java, ['-cp', classpath, 'cn.between.BetweenApplication',
  '--server.address=127.0.0.1', '--server.port=18967', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:record-sorting-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.demo=false', '--between.media-directory=' + join(runtime, 'uploads'),
  '--between.email.enabled=false', '--between.admin.ids=', '--between.admin.mail-config-file=',
], { cwd: source, env, windowsHide: true, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.on('exit', code => { process.exitCode = code ?? 0 })
