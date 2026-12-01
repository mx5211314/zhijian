import { spawn } from 'node:child_process'
import { copyFile, mkdir, unlink } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTestMailbox } from './test-mailbox.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const validation = process.env.BETWEEN_NOTIFICATION_E2E_DIRECTORY ?? join(root, 'runtime', 'notification-e2e')
const jar = process.env.BETWEEN_NOTIFICATION_E2E_JAR ?? join(root, 'backend', 'target', 'zhijian-api.jar')
if (!existsSync(jar)) throw new Error('请先在 backend 完成 Maven package，或设置 BETWEEN_NOTIFICATION_E2E_JAR 指向独立构建的 JAR')
const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
let java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', javaName) : javaName
if (!process.env.JAVA_HOME && existsSync(join(homedir(), '.jdks'))) {
  const jdk = readdirSync(join(homedir(), '.jdks')).find(name => name.includes('21') && existsSync(join(homedir(), '.jdks', name, 'bin', javaName)))
  if (jdk) java = join(homedir(), '.jdks', jdk, 'bin', javaName)
}
const jarDirectory = join(validation, 'server-jars')
await mkdir(jarDirectory, { recursive: true })
const runtimeJar = join(jarDirectory, 'api-' + randomUUID() + '.jar')
await copyFile(jar, runtimeJar)
const mailbox = await createTestMailbox({ httpPort: 18134, captureNotifications: true })
const isolatedEnv = { ...process.env }
for (const key of Object.keys(isolatedEnv)) {
  if (/^(SMTP_|EMAIL_|SPRING_MAIL_|BETWEEN_ADMIN_IDS$|BETWEEN_MAIL_CONFIG_FILE$)/.test(key)) delete isolatedEnv[key]
}
// 独立端口、内存库、测试邮箱与 JAR 副本，不改本地预览和其他任务的测试服务。
const child = spawn(java, [
  '-jar', runtimeJar, '--server.port=18131', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:notification-preferences-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(validation, 'uploads'),
  '--between.admin.ids=1', '--between.admin.mail-config-file=',
  '--between.email.enabled=true', '--between.email.host=127.0.0.1', '--between.email.port=' + mailbox.smtpPort,
  '--between.email.username=', '--between.email.password=', '--between.email.from=between@example.test', '--between.email.security=NONE',
  '--between.notifications.interval-ms=1000',
], { cwd: join(root, 'backend'), stdio: 'inherit', windowsHide: true, env: isolatedEnv })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', async error => {
  mailbox.close(); await unlink(runtimeJar).catch(() => {})
  process.stderr.write(error.message); process.exitCode = 1
})
child.on('exit', async code => {
  mailbox.close(); await unlink(runtimeJar).catch(() => {}); process.exitCode = code ?? 0
})
