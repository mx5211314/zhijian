import { createServer } from 'node:http'
import { proxyApi } from './tunnel-proxy.mjs'
import { createReadStream } from 'node:fs'
import { stat, realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, extname, sep } from 'node:path'

const root = dirname(fileURLToPath(import.meta.url))
const dist = resolve(root, 'dist')
const port = Number(process.env.BETWEEN_TUNNEL_PORT || 3000)
const allowedHosts = new Set(['xin521.zh.kg', '127.0.0.1', 'localhost'])
const backend = new URL('http://127.0.0.1:18082')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.gz': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
}

function error(response, status, message) {
  if (response.headersSent) return response.destroy()
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  response.end(JSON.stringify({ code: 'TUNNEL_REQUEST_FAILED', message }))
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'same-origin')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  )
  const host = String(request.headers.host || '')
    .toLowerCase()
    .split(':')[0]
  if (!allowedHosts.has(host)) return error(response, 403, '访问域名不匹配')
  if (!request.url?.startsWith('/') || request.url.startsWith('//') || request.url.length > 8192)
    return error(response, 400, '请求地址不正确')
  let pathname
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname)
  } catch {
    return error(response, 400, '请求地址不正确')
  }
  if (pathname.startsWith('/api/')) return proxyApi(request, response, backend)
  if (pathname.startsWith('/ocr/v7/')) {
    response.setHeader('Content-Security-Policy',
      "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'; object-src 'none'")
  }
  if (!['GET', 'HEAD'].includes(request.method)) return error(response, 405, '请求方式不受支持')
  if (
    pathname.includes('\\') ||
    pathname.includes(String.fromCharCode(0)) ||
    pathname.split('/').some((part) => part.startsWith('.')) ||
    /^\/(src|node_modules|@vite|@fs)(\/|$)/.test(pathname)
  )
    return error(response, 404, '内容不存在')
  try {
    let path = resolve(dist, '.' + pathname)
    if (path !== dist && !path.startsWith(dist + sep)) return error(response, 404, '内容不存在')
    let info = await stat(path).catch(() => null)
    if (!info?.isFile()) {
      if (extname(pathname)) return error(response, 404, '内容不存在')
      path = resolve(dist, 'index.html')
      info = await stat(path)
    }
    if (!(await realpath(path)).startsWith(dist + sep) || !types[extname(path)])
      return error(response, 404, '内容不存在')
    response.writeHead(200, {
      'Content-Type': types[extname(path)],
      'Content-Length': info.size,
      'Cache-Control': pathname.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : extname(path) === '.html' || ['/sw.js', '/build-version.json'].includes(pathname)
          ? 'no-store'
          : 'public, max-age=3600',
    })
    if (request.method === 'HEAD') return response.end()
    createReadStream(path)
      .on('error', () => response.destroy())
      .pipe(response)
  } catch {
    error(response, 503, '前端构建文件暂时不可用，请重新启动网站')
  }
})

server.listen(port, '127.0.0.1', () =>
  console.log('[tunnel] 前端已就绪，端口 ' + server.address().port + '，API 使用当前 18082'),
)
server.on('error', () => {
  console.error('[tunnel] 前端入口启动失败，请检查端口和构建文件')
  process.exitCode = 1
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close())
