import { spawn } from 'node:child_process'
import { existsSync, createReadStream, statSync } from 'node:fs'
import { copyFile, mkdir, unlink } from 'node:fs/promises'
import { createServer, request as proxyRequest } from 'node:http'
import { join, resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const jar = process.env.BETWEEN_PUBLISH_TEST_JAR
const dist = process.env.BETWEEN_PUBLISH_TEST_DIST
const apiPort = Number(process.env.BETWEEN_PUBLISH_TEST_API_PORT ?? 18117)
const sitePort = Number(process.env.BETWEEN_PUBLISH_TEST_SITE_PORT ?? 5217)
if (!jar || !dist || !existsSync(jar) || !existsSync(join(dist, 'index.html')))
  throw new Error('请指定 BETWEEN_PUBLISH_TEST_JAR 和 BETWEEN_PUBLISH_TEST_DIST，使用隔离构建产物验收。')
const runtime = join(root, 'runtime/publish-flow-e2e', randomUUID())
await mkdir(runtime, { recursive: true })
const runtimeJar = join(runtime, 'api.jar')
await copyFile(resolve(jar), runtimeJar)
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/java.exe') : 'java'
const env = { ...process.env }
for (const name of Object.keys(env))
  if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_|REGISTRATION_MODE$)/.test(name)) delete env[name]
const child = spawn(java, ['-jar', runtimeJar,
  '--server.address=127.0.0.1', '--server.port=' + apiPort, '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:publish-flow-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(runtime, 'uploads'), '--between.email.enabled=false',
  '--between.admin.ids=', '--between.admin.mail-config-file=', '--between.moderation.reviewer-ids=',
], { cwd: runtime, env, windowsHide: true, stdio: 'inherit' })
const staticRoot = resolve(dist)
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json' }
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1:' + sitePort)
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    const upstream = proxyRequest({ hostname: '127.0.0.1', port: apiPort, path: request.url,
      method: request.method, headers: { ...request.headers, host: '127.0.0.1:' + apiPort } }, incoming => {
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
  response.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
  createReadStream(file).pipe(response)
})
server.listen(sitePort, '127.0.0.1')
function stop() { server.close(); child.kill() }
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop)
child.on('error', async error => { server.close(); await unlink(runtimeJar).catch(() => {}); console.error(error.message); process.exitCode = 1 })
child.on('exit', async code => { server.close(); await unlink(runtimeJar).catch(() => {}); process.exitCode = code ?? 0 })
