import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const backend = resolve(root, process.env.HELP_CENTER_BACKEND ?? 'backend')
const jar = join(backend, 'target/zhijian-api.jar')
if (!existsSync(jar)) throw new Error('请先完成帮助中心后端打包')
const javaHome = process.env.JAVA_HOME ?? join(homedir(), '.jdks/jdk-21.0.13+9')
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
const child = spawn(join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), [
  '-jar', jar, '--server.port=18338', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:help-center-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(root, 'runtime/help-center-validation/uploads'),
  '--between.operations.directory=' + join(root, 'runtime/help-center-validation/operations'),
  '--between.admin.ids=1', '--between.email.enabled=false', '--between.admin.mail-config-file=',
  '--between.notifications.scheduling-enabled=false', '--between.occasion.scheduling-enabled=false',
  '--between.record-protection.scheduling-enabled=false', '--between.shared-items.scheduling-enabled=false',
], { cwd: backend, env, windowsHide: true, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { console.error(error.message); process.exitCode = 1 })
child.on('exit', code => { process.exitCode = code ?? 0 })
