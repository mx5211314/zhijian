import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const validation = join(root, 'runtime/collaborative-writing-validation-20261126')
const backend = readFileSync(join(validation, 'backend-path.txt'), 'utf8').replace(/^\uFEFF/, '').trim()
const executable = process.platform === 'win32' ? 'java.exe' : 'java'
const jdk = readdirSync(join(homedir(), '.jdks')).find(name => name.includes('21') && existsSync(join(homedir(), '.jdks', name, 'bin', executable)))
if (!jdk) throw new Error('需要 Java 21')
const jar = join(backend, 'target/zhijian-api.jar')
if (!existsSync(jar)) throw new Error('请先在协作隔离副本打包后端')
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
const child = spawn(join(homedir(), '.jdks', jdk, 'bin', executable), [
  '-jar', jar, '--server.port=18093', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:collaborative-writing-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(validation, 'browser-uploads'), '--between.email.enabled=false',
  '--between.admin.ids=', '--between.moderation.reviewer-ids=',
  '--between.notifications.scheduling-enabled=false', '--between.occasion.scheduling-enabled=false',
], { cwd: backend, env, stdio: 'inherit', windowsHide: true })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.on('exit', code => { process.exitCode = code ?? 0 })
