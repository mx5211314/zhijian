import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const backend = process.env.MONITORING_E2E_BACKEND_DIR ?? readFileSync(join(root, 'runtime/monitoring-backend-path.txt'), 'utf8').trim()
const jar = join(backend, 'target/zhijian-api.jar')
if (!existsSync(jar)) throw new Error('请先在监控隔离副本完成后端 verify')
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/java.exe') : join(homedir(), '.jdks/jdk-21.0.13+9/bin/java.exe')
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
const child = spawn(java, [
  '-jar', jar, '--server.port=18197', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:monitoring-browser;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.admin.ids=1', '--between.email.enabled=false',
  '--between.media-directory=' + join(backend, 'target/browser-uploads'),
  '--between.operations.directory=' + join(backend, 'target/browser-operations'),
  ...['notifications', 'occasion', 'capsules', 'record-protection', 'shared-items'].map(key => '--between.' + key + '.scheduling-enabled=false'),
], { cwd: backend, env, windowsHide: true, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { console.error(error.message); process.exitCode = 1 })
child.on('exit', code => { process.exitCode = code ?? 0 })
