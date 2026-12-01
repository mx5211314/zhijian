import { createServer, request as proxy } from 'node:http'
import { createReadStream, existsSync, statSync, realpathSync } from 'node:fs'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const root = resolve(workspace, process.env.SMART_ORGANIZATION_FRONTEND_DIR ?? 'frontend/dist')
if (!existsSync(resolve(root, 'index.html'))) throw new Error('请先构建智能整理的前端产物。')
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm',
  '.gz': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8',
}
const pagePolicy = "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
const workerPolicy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'; object-src 'none'"
const server = createServer((request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'same-origin')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Content-Security-Policy', pagePolicy)
  let pathname
  try { pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1:5281').pathname) }
  catch { response.writeHead(400); response.end(); return }
  if (pathname.startsWith('/api/')) {
    const upstream = proxy({ hostname: '127.0.0.1', port: 18181, path: request.url,
      method: request.method, headers: { ...request.headers, host: '127.0.0.1:18181' } }, result => {
      response.writeHead(result.statusCode ?? 502, result.headers)
      result.pipe(response)
    })
    upstream.on('error', () => { if (!response.headersSent) response.writeHead(502); response.end('智能整理验证后端尚未就绪') })
    request.pipe(upstream)
    return
  }
  if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405); response.end(); return }
  if (pathname.includes(String.fromCharCode(92)) || pathname.split('/').some(part => part.startsWith('.'))) {
    response.writeHead(404); response.end(); return
  }
  let file = resolve(root, '.' + pathname)
  if (!file.startsWith(root + sep) && file !== root) { response.writeHead(404); response.end(); return }
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (extname(pathname) || pathname.startsWith('/ocr/')) { response.writeHead(404); response.end(); return }
    file = resolve(root, 'index.html')
  }
  if (!realpathSync(file).startsWith(root + sep) || !types[extname(file)]) { response.writeHead(404); response.end(); return }
  if (pathname.startsWith('/ocr/v7/')) response.setHeader('Content-Security-Policy', workerPolicy)
  response.writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': 'no-store' })
  if (request.method === 'HEAD') { response.end(); return }
  createReadStream(file).on('error', () => response.destroy()).pipe(response)
})
server.listen(5281, '127.0.0.1', () => console.log('智能整理构建产物与 CSP 验证入口已就绪。'))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)))
