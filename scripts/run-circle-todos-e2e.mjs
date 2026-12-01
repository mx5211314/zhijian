import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { copyFile, mkdir, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const directory = join(root, 'runtime/circle-todos-validation')
await mkdir(directory, { recursive: true })
const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
const jdks = join(homedir(), '.jdks')
const jdk = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin', javaName)))
if (!jdk) throw new Error('需要 Java 21')
const jar = join(directory, 'api-' + randomUUID() + '.jar')
await copyFile(join(root, 'backend/target/zhijian-api.jar'), jar)
const env = { ...process.env }
// 测试不用开发或生产的数据库、邮件、权限和私有文件配置。
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
const child = spawn(join(jdks, jdk, 'bin', javaName), [
  '-jar', jar, '--server.port=18115', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:circle-todos-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(directory, 'uploads'), '--between.email.enabled=false',
  '--between.admin.ids=1', '--between.moderation.reviewer-ids=2', '--between.admin.mail-config-file=',
  '--between.notifications.scheduling-enabled=false', '--between.occasion.scheduling-enabled=false',
], { cwd: join(root, 'backend'), env, stdio: 'inherit', windowsHide: true })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.once('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.once('exit', async code => { await unlink(jar).catch(() => {}); process.exitCode = code ?? 0 })
