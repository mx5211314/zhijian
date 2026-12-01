import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
const jdks = join(homedir(), '.jdks')
const jdk = process.env.JAVA_HOME ?? (existsSync(jdks) ? readdirSync(jdks).map(name => join(jdks, name)).find(path => path.includes('21') && existsSync(join(path, 'bin', javaName))) : undefined)
const jar = resolve(root, process.env.BETWEEN_SEARCH_JAR ?? 'backend/target/zhijian-api.jar')
const env = { ...process.env }
for (const key of Object.keys(env))
  if (/^(SMTP_|EMAIL_|SPRING_MAIL_|BETWEEN_ADMIN_IDS$|BETWEEN_MAIL_CONFIG_FILE$)/.test(key)) delete env[key]
const child = spawn(jdk ? join(jdk, 'bin', javaName) : javaName, [
  '-jar', jar, '--server.port=18114', '--spring.profiles.active=demo', '--between.demo=false',
  '--spring.datasource.url=jdbc:h2:mem:search-experience;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(root, 'runtime/search-experience-e2e/uploads'),
  '--between.email.enabled=false', '--between.admin.ids=', '--between.admin.mail-config-file=',
], { cwd: root, env, windowsHide: true, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.on('exit', code => { process.exitCode = code ?? 0 })
