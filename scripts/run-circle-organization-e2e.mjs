import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const backend = process.env.CIRCLE_ORGANIZATION_E2E_BACKEND_DIR
  ? resolve(root, process.env.CIRCLE_ORGANIZATION_E2E_BACKEND_DIR)
  : join(root, 'runtime', 'circle-organization-20261127', 'backend-current')
const jar = join(backend, 'target', 'zhijian-api.jar')
if (!existsSync(jar)) throw new Error('请先构建圈子整理的独立验证后端')
const jdks = join(homedir(), '.jdks')
const candidate = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin', 'java.exe')))
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java.exe') : join(jdks, candidate, 'bin', 'java.exe')
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
const child = spawn(java, [
  '-jar', jar, '--server.port=18113', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:circle-organization-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=../uploads', '--between.email.enabled=false', '--between.admin.ids=',
  '--between.moderation.reviewer-ids=', '--between.notifications.scheduling-enabled=false',
  '--between.occasion.scheduling-enabled=false',
], { cwd: backend, env, windowsHide: true, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { console.error(error.message); process.exitCode = 1 })
child.on('exit', code => { process.exitCode = code ?? 0 })
