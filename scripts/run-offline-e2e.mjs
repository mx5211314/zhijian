import { spawn } from 'node:child_process'
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs'
import { copyFile, mkdir, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { createServer, request as proxyRequest } from 'node:http'
import { homedir } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const jar = process.env.BETWEEN_OFFLINE_TEST_JAR
const dist = process.env.BETWEEN_OFFLINE_TEST_DIST
if (!jar || !dist || !existsSync(jar) || !existsSync(join(dist, 'sw.js')))
  throw new Error('请通过 BETWEEN_OFFLINE_TEST_JAR 和 BETWEEN_OFFLINE_TEST_DIST 指定隔离测试的后端与构建产物')
const backend = resolve(dirname(fileURLToPath(import.meta.url)), '../runtime/offline-writing-e2e', randomUUID())
await mkdir(backend, { recursive: true })
const runtimeJar = join(backend, 'api.jar')
await copyFile(resolve(jar), runtimeJar)
const staticRoot = resolve(dist)
const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
let java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', javaName) : javaName
const jdks = join(homedir(), '.jdks')
if (!process.env.JAVA_HOME && existsSync(jdks)) {
  const candidate = readdirSync(jdks).find(name => name.includes('21') && existsSync(join(jdks, name, 'bin', javaName)))
  if (candidate) java = join(jdks, candidate, 'bin', javaName)
}
const env = { ...process.env }
for (const name of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_|REGISTRATION_MODE$)/.test(name)) delete env[name]
const child = spawn(java, ['-jar', runtimeJar, '--server.address=127.0.0.1', '--server.port=18088',
  '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:offline-writing-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(backend, 'uploads'), '--between.email.enabled=false',
  '--between.admin.ids=', '--between.admin.mail-config-file=', '--between.moderation.reviewer-ids='],
  { cwd: backend, env, windowsHide: true, stdio: 'inherit' })

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json' }
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1:5188')
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    const upstream = proxyRequest({ hostname: '127.0.0.1', port: 18088, path: request.url,
      method: request.method, headers: { ...request.headers, host: '127.0.0.1:18088' } }, incoming => {
      response.writeHead(incoming.statusCode ?? 502, incoming.headers)
      incoming.pipe(response)
    })
    upstream.on('error', () => { response.writeHead(502); response.end('测试后端尚未就绪') })
    request.pipe(upstream)
    return
  }
  let file
  try { file = resolve(staticRoot, '.' + decodeURIComponent(url.pathname)) }
  catch { response.writeHead(400); response.end(); return }
  if (!file.startsWith(staticRoot + sep) && file !== staticRoot) { response.writeHead(403); response.end(); return }
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (extname(url.pathname)) { response.writeHead(404); response.end(); return }
    file = join(staticRoot, 'index.html')
  }
  response.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': 'no-store', 'Service-Worker-Allowed': '/' })
  createReadStream(file).pipe(response)
})
server.listen(5188, '127.0.0.1')
function stop() { server.close(); child.kill() }
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop)
child.on('error', async error => { console.error(error.message); server.close(); await unlink(runtimeJar).catch(() => {}); process.exitCode = 1 })
child.on('exit', async code => { server.close(); await unlink(runtimeJar).catch(() => {}); process.exitCode = code ?? 0 })
