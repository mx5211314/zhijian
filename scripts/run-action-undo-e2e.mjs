import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { copyFile, mkdir, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
const jdks = join(homedir(), '.jdks')
const jdk = process.env.JAVA_HOME ?? (existsSync(jdks)
  ? readdirSync(jdks).map(name => join(jdks, name)).find(path => path.includes('21') && existsSync(join(path, 'bin', javaName)))
  : undefined)
const directory = join(root, 'runtime/action-undo-e2e')
await mkdir(directory, { recursive: true })
const jar = join(directory, 'api-' + randomUUID() + '.jar')
await copyFile(process.env.BETWEEN_ACTION_UNDO_JAR ?? join(root, 'backend/target/zhijian-api.jar'), jar)
const env = { ...process.env }
for (const key of Object.keys(env))
  if (/^(SMTP_|EMAIL_|SPRING_MAIL_|BETWEEN_ADMIN_IDS$|BETWEEN_MAIL_CONFIG_FILE$)/.test(key)) delete env[key]
const child = spawn(jdk ? join(jdk, 'bin', javaName) : javaName, [
  '-jar', jar, '--server.port=18137', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:action-undo-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(directory, 'uploads'), '--between.email.enabled=false',
  '--between.admin.ids=', '--between.admin.mail-config-file=',
], { cwd: join(root, 'backend'), stdio: 'inherit', windowsHide: true, env })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.on('exit', async code => { await unlink(jar).catch(() => {}); process.exitCode = code ?? 0 })
