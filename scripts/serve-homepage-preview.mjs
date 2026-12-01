import { createServer, request as proxyRequest } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'runtime', 'homepage-validation-20261126', 'dist')
if (!existsSync(resolve(root, 'index.html'))) throw new Error('请先构建首页个性化的独立前端验证产物')
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' }
const server = createServer((request, response) => {
  const pathname = new URL(request.url ?? '/', 'http://127.0.0.1:5198').pathname
  if (pathname.startsWith('/api/')) {
    const upstream = proxyRequest({ hostname: '127.0.0.1', port: 18098, path: request.url, method: request.method, headers: { ...request.headers, host: '127.0.0.1:18098' } }, result => {
      response.writeHead(result.statusCode ?? 502, result.headers); result.pipe(response)
    })
    upstream.on('error', () => { if (!response.headersSent) response.writeHead(502); response.end('本地验证后端尚未就绪') })
    request.pipe(upstream)
    return
  }
  let file
  try { file = resolve(root, '.' + decodeURIComponent(pathname)) }
  catch { response.writeHead(400); response.end(); return }
  if (file !== root && !file.startsWith(root + sep)) { response.writeHead(403); response.end(); return }
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (extname(pathname)) { response.writeHead(404); response.end(); return }
    file = resolve(root, 'index.html')
  }
  response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
  createReadStream(file).pipe(response)
})
server.listen(5198, '127.0.0.1', () => console.log('首页个性化独立预览：http://127.0.0.1:5198'))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)))
