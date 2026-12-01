import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { mkdir, copyFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const directory = join(root, 'runtime/accessibility-20261127')
await mkdir(directory, { recursive: true })
const source = process.env.BETWEEN_ACCESSIBILITY_JAR ?? join(directory, 'backend/target/zhijian-api.jar')
if (!existsSync(source)) throw new Error('请先构建可访问性验证用的独立后端 JAR')
const jar = join(directory, 'browser-api-' + randomUUID() + '.jar')
await copyFile(source, jar)
const binary = process.platform === 'win32' ? 'java.exe' : 'java'
const jdks = join(homedir(), '.jdks')
const jdk = process.env.JAVA_HOME ?? (existsSync(jdks) ? readdirSync(jdks).map(name => join(jdks, name)).find(path => path.includes('21') && existsSync(join(path, 'bin', binary))) : undefined)
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
const child = spawn(jdk ? join(jdk, 'bin', binary) : binary, [
  '-jar', jar, '--server.port=18118', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:accessibility-' + randomUUID() + ';MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(directory, 'uploads'),
  '--between.email.enabled=false', '--between.admin.ids=1', '--between.admin.mail-config-file=',
  '--between.moderation.reviewer-ids=2', '--between.notifications.scheduling-enabled=false', '--between.occasion.scheduling-enabled=false',
], { cwd: directory, env, stdio: 'inherit', windowsHide: true })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { console.error(error.message); process.exitCode = 1 })
child.on('exit', code => { process.exitCode = code ?? 0 })
