import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
let java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', javaName) : javaName
const jdks = join(homedir(), '.jdks')
if (!process.env.JAVA_HOME && existsSync(jdks)) {
  const candidate = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin', javaName)))
  if (candidate) java = join(jdks, candidate, 'bin', javaName)
}
const validationRoot = join(root, 'runtime', 'footprints-validation-20261126')
const pointer = join(validationRoot, 'final-backend-path.txt')
const backend = existsSync(pointer) ? resolve(root, readFileSync(pointer, 'utf8').trim()) : join(validationRoot, 'backend')
const jar = join(backend, 'target', 'zhijian-api.jar')
if (!existsSync(jar)) throw new Error('请先在足迹地图独立验证目录打包后端')
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key]
const child = spawn(java, [
  '-jar', jar, '--server.port=18091', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:footprints-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=../uploads', '--between.email.enabled=false', '--between.admin.ids=', '--between.moderation.reviewer-ids=',
  '--between.notifications.scheduling-enabled=false', '--between.occasion.scheduling-enabled=false',
], { cwd: backend, env, windowsHide: true, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.on('exit', code => { process.exitCode = code ?? 0 })
