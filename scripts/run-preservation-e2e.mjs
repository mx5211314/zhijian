import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const runtime = join(root, 'runtime/preservation-validation')
mkdirSync(runtime, { recursive: true })
const jar = join(runtime, 'server-' + randomUUID() + '.jar')
const source = resolve(root, process.env.PRESERVATION_E2E_BACKEND ?? 'backend', 'target/zhijian-api.jar')
if (!existsSync(source)) throw new Error('请先完成后端打包')
copyFileSync(source, jar)
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
const javaHome = process.env.JAVA_HOME ?? join(homedir(), '.jdks/jdk-21.0.13+9')
const child = spawn(join(javaHome, 'bin/java.exe'), [
  '-jar', jar, '--server.port=18396', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:preservation-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(runtime, 'uploads'),
  '--between.operations.directory=' + join(runtime, 'operations'),
  '--between.admin.ids=1', '--between.email.enabled=false', '--between.admin.mail-config-file=',
  ...['notifications', 'occasion', 'record-protection', 'shared-items', 'preservation'].map(name => '--between.' + name + '.scheduling-enabled=false'),
], { cwd: join(root, 'backend'), env, windowsHide: true, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { rmSync(jar, { force: true }); console.error(error.message); process.exitCode = 1 })
child.on('exit', code => { rmSync(jar, { force: true }); process.exitCode = code ?? 0 })
