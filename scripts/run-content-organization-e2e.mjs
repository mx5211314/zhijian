import { spawn } from 'node:child_process'
import { copyFile, mkdir, unlink } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const binary = process.platform === 'win32' ? 'java.exe' : 'java'
const jdkRoot = join(homedir(), '.jdks')
const jdk = process.env.JAVA_HOME ?? (existsSync(jdkRoot) ? readdirSync(jdkRoot).map(name => join(jdkRoot, name)).find(path => path.includes('21') && existsSync(join(path, 'bin', binary))) : undefined)
const java = jdk ? join(jdk, 'bin', binary) : binary
const directory = join(root, 'runtime', 'content-organization-e2e')
await mkdir(directory, { recursive: true })
const jar = join(directory, 'server-' + randomUUID() + '.jar')
const sourceJar = process.env.BETWEEN_CONTENT_ORGANIZATION_JAR
  ? resolve(root, process.env.BETWEEN_CONTENT_ORGANIZATION_JAR)
  : join(root, 'backend', 'target', 'zhijian-api.jar')
await copyFile(sourceJar, jar)
const environment = { ...process.env }
for (const key of Object.keys(environment))
  if (/^(SMTP_|EMAIL_|SPRING_MAIL_|BETWEEN_ADMIN_IDS$|BETWEEN_MAIL_CONFIG_FILE$)/.test(key)) delete environment[key]
const child = spawn(java, ['-jar', jar, '--server.port=18097', '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:content-organization-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(directory, 'uploads'), '--between.email.enabled=false',
  '--between.admin.ids=', '--between.admin.mail-config-file='],
  { cwd: join(root, 'backend'), stdio: 'inherit', windowsHide: true, env: environment })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill())
child.on('error', error => { process.stderr.write(error.message); process.exitCode = 1 })
child.on('exit', async code => { await unlink(jar).catch(() => {}); process.exitCode = code ?? 0 })
