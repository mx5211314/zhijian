import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { copyFile, mkdir, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createTestMailbox } from './test-mailbox.mjs'

const root = resolve(import.meta.dirname, '..')
const backend = resolve(root, process.env.BETWEEN_ACCOUNT_SECURITY_E2E_BACKEND_DIR ?? 'backend')
const validation = resolve(root, process.env.BETWEEN_ACCOUNT_SECURITY_E2E_DIRECTORY ?? 'runtime/account-security-e2e')
const jar = join(backend, 'target', 'zhijian-api.jar')
if (!existsSync(jar)) throw new Error('请先在隔离后端完成 Maven package，或设置 BETWEEN_ACCOUNT_SECURITY_E2E_BACKEND_DIR 指向已构建的后端目录')
const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
let java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', javaName) : javaName
const jdks = join(homedir(), '.jdks')
if (!process.env.JAVA_HOME && existsSync(jdks)) {
  const candidate = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin', javaName)))
  if (candidate) java = join(jdks, candidate, 'bin', javaName)
}
const jarDirectory = join(validation, 'server-jars')
await mkdir(jarDirectory, { recursive: true })
const runtimeJar = join(jarDirectory, 'api-' + randomUUID() + '.jar')
await copyFile(jar, runtimeJar)
let mailbox
try {
  mailbox = await createTestMailbox({ httpPort: 18180 })
} catch (error) {
  await unlink(runtimeJar).catch(() => {})
  throw error
}
const env = { ...process.env }
for (const key of Object.keys(env)) {
  if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_|REGISTRATION_MODE$)/.test(key)) delete env[key]
}
// 独立端口、内存库、收件箱和 JAR 副本，只验证本地测试数据。
const child = spawn(java, [
  '-jar', runtimeJar, '--server.port=18179', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:account-security-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(validation, 'uploads'),
  '--between.email.enabled=true', '--between.email.host=127.0.0.1', '--between.email.port=' + mailbox.smtpPort,
  '--between.email.username=', '--between.email.password=', '--between.email.from=between@example.test', '--between.email.security=NONE',
  '--between.admin.ids=', '--between.admin.mail-config-file=', '--between.moderation.reviewer-ids=',
  '--between.notifications.scheduling-enabled=false', '--between.occasion.scheduling-enabled=false',
], { cwd: validation, env, stdio: 'inherit', windowsHide: true })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
async function cleanup() {
  mailbox.close()
  await unlink(runtimeJar).catch(() => {})
}
child.on('error', async error => {
  await cleanup(); console.error(error.message); process.exitCode = 1
})
child.on('exit', async code => {
  await cleanup(); process.exitCode = code ?? 0
})
