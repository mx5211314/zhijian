import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const jar = process.env.BETWEEN_DRAFT_AUTOSAVE_TEST_JAR
if (!jar || !existsSync(jar)) throw new Error('请通过 BETWEEN_DRAFT_AUTOSAVE_TEST_JAR 指定隔离后端产物')
const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
const jdks = join(homedir(), '.jdks')
const jdk = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin', javaName)))
if (!jdk) throw new Error('需要 Java 21')
const env = { ...process.env }
for (const key of Object.keys(env))
  if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_|REGISTRATION_MODE$)/.test(key)) delete env[key]
const child = spawn(join(jdks, jdk, 'bin', javaName), [
  '-jar', resolve(jar), '--server.address=127.0.0.1', '--server.port=18117',
  '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:draft-autosave-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(dirname(resolve(jar)), 'draft-autosave-test-uploads'),
  '--between.email.enabled=false', '--between.admin.ids=', '--between.admin.mail-config-file=',
  '--between.moderation.reviewer-ids=', '--between.notifications.scheduling-enabled=false',
  '--between.occasion.scheduling-enabled=false',
], { cwd: root, env, stdio: 'inherit', windowsHide: true })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.on('exit', code => { process.exitCode = code ?? 0 })
