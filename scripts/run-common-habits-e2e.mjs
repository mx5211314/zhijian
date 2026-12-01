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
const jar = process.env.BETWEEN_HABITS_E2E_JAR ?? join(root, 'backend', 'target', 'zhijian-api.jar')
if (!existsSync(jar)) throw new Error('请先打包 backend，再运行共同习惯验收')
const directory = join(root, 'runtime', 'common-habits-20261127')
await mkdir(directory, { recursive: true })
const runtimeJar = join(directory, 'api-' + randomUUID() + '.jar')
await copyFile(jar, runtimeJar)
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(SMTP_|EMAIL_|SPRING_|BETWEEN_ADMIN_IDS$|BETWEEN_MAIL_CONFIG_FILE$)/.test(key)) delete env[key]
// 浏览器验收使用独立内存库和端口，不读取开发数据或邮件配置。
const child = spawn(java, [
  '-jar', runtimeJar, '--server.port=18195', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:common-habits-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(directory, 'uploads'),
  '--between.admin.mail-config-file=', '--between.email.enabled=false', '--between.habits.scheduling-enabled=false',
], { cwd: join(root, 'backend'), env, stdio: 'inherit', windowsHide: true })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.on('exit', async code => { await unlink(runtimeJar).catch(() => {}); process.exitCode = code ?? 0 })
