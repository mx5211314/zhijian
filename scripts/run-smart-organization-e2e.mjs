import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const backend = resolve(root, process.env.SMART_ORGANIZATION_BACKEND ?? 'backend')
const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
const jdks = join(homedir(), '.jdks')
const jdk = process.env.JAVA_HOME ?? readdirSync(jdks).map(name => join(jdks, name)).find(path => path.includes('21') && existsSync(join(path, 'bin', javaName)))
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
const jarDirectory = join(root, 'runtime/smart-organization/server-jars')
mkdirSync(jarDirectory, { recursive: true })
const runtimeJar = join(jarDirectory, randomUUID() + '.jar')
copyFileSync(join(backend, 'target/zhijian-api.jar'), runtimeJar)
const child = spawn(jdk ? join(jdk, 'bin', javaName) : javaName, [
  '-jar', runtimeJar, '--server.port=18181', '--spring.profiles.active=demo', '--between.demo=false',
  '--spring.datasource.url=jdbc:h2:mem:smart-organization-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(root, 'runtime/smart-organization/uploads'),
  '--between.email.enabled=false', '--between.admin.ids=', '--between.admin.mail-config-file=',
  '--between.notifications.scheduling-enabled=false', '--between.occasion.scheduling-enabled=false',
], { cwd: backend, env, windowsHide: true, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.on('exit', code => { rmSync(runtimeJar, { force: true }); process.exitCode = code ?? 0 })
