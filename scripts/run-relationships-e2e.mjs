import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const javaHome = process.env.JAVA_HOME ?? join(homedir(), '.jdks', 'jdk-21.0.13+9')
const java = join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
const source = process.env.BETWEEN_RELATIONSHIPS_JAR ?? join(root, 'backend/target/zhijian-api.jar')
if (!existsSync(source)) throw new Error('请先完成后端 package，或设置 BETWEEN_RELATIONSHIPS_JAR')
const runtime = join(root, 'runtime/relationships-validation-20261127')
await mkdir(runtime, { recursive: true })
const jar = join(runtime, 'e2e-' + randomUUID() + '.jar')
await copyFile(source, jar)
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
const child = spawn(java, [
  '-jar', jar, '--server.port=18293', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:relationships-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(runtime, 'uploads'), '--between.email.enabled=false',
  '--between.admin.ids=', '--between.admin.mail-config-file=',
  '--between.notifications.scheduling-enabled=false', '--between.occasion.scheduling-enabled=false',
], { cwd: join(root, 'backend'), env, windowsHide: true, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.on('exit', async code => { await unlink(jar).catch(() => {}); process.exitCode = code ?? 0 })
