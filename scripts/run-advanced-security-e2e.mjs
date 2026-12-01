import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { mkdir, copyFile, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const root = resolve(import.meta.dirname, '..')
const backend = resolve(root, process.env.BETWEEN_ADVANCED_SECURITY_BACKEND_DIR ?? 'backend')
const directory = resolve(root, 'runtime/advanced-security-e2e')
await mkdir(directory, { recursive: true })
const jar = join(directory, 'api-' + randomUUID() + '.jar')
await copyFile(join(backend, 'target/zhijian-api.jar'), jar)
const jdks = join(homedir(), '.jdks')
let java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/java.exe') : 'java'
if (!process.env.JAVA_HOME && process.platform === 'win32' && existsSync(jdks)) {
  const candidate = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin/java.exe')))
  if (candidate) java = join(jdks, candidate, 'bin/java.exe')
}
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_|REGISTRATION_MODE$)/.test(key)) delete env[key]
const child = spawn(java, ['-jar', jar, '--server.port=18282', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:advanced-security-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(directory, 'uploads'), '--between.security.key-file=' + join(directory, 'totp.key'),
  '--between.email.enabled=false', '--between.admin.ids=', '--between.admin.mail-config-file=', '--between.moderation.reviewer-ids=',
  '--between.notifications.scheduling-enabled=false', '--between.occasion.scheduling-enabled=false'],
  { cwd: directory, env, stdio: 'inherit', windowsHide: true })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', async error => { await unlink(jar).catch(() => {}); console.error(error.message); process.exitCode = 1 })
child.on('exit', async code => { await unlink(jar).catch(() => {}); process.exitCode = code ?? 0 })
