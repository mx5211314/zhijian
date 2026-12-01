import { Agent, request as httpRequest } from 'node:http'
import { randomUUID } from 'node:crypto'

const hopHeaders = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])
const agent = new Agent({ keepAlive: true, maxSockets: 32, maxFreeSockets: 8, timeout: 10000 })
const maxBodyBytes = 9 * 1024 * 1024

/** 日志只保留路由模板，不记录令牌、账号、查询参数或请求体。 */
export function safeApiRoute(url) {
  const path = String(url).split('?')[0]
  if (/^\/api\/media\/[^/]+$/.test(path)) return '/api/media/:id'
  const known = [
    /^\/api\/auth\/(config|csrf|me|login|logout|register|security|recover|email)(\/.*)?$/,
    /^\/api\/auth\/email-recovery\/(config|code|reset)$/,
    /^\/api\/health\/(live|ready)$/,
    /^\/api\/(circles|posts|drafts|notifications|announcements|media|profile|blocks|reports|memories)(\/[0-9]+)*(\/[a-z-]+)*(\/[0-9]+)*$/,
    /^\/api\/admin\/(capabilities|mail|announcements)(\/[0-9]+)*(\/[a-z-]+)*$/,
  ]
  if (known.some((pattern) => pattern.test(path))) return path.replace(/\/[0-9]+/g, '/:id')
  if (/^\/api\/invitations\/[^/]+(?:\/accept)?$/.test(path))
    return '/api/invitations/:token' + (path.endsWith('/accept') ? '/accept' : '')
  if (/^\/api\/public\/posts\/[^/]+(?:\/media\/[^/]+|\/reports)?$/.test(path))
    return '/api/public/posts/:token'
  return '/api/<unmapped>'
}

export function proxyApi(request, response, backend, log = console.log) {
  const started = Date.now(),
    requestId = randomUUID()
  response.setHeader('X-Request-ID', requestId)
  const writeLog = (status, reason) =>
    log(
      JSON.stringify({
        event: 'api-proxy',
        requestId,
        method: request.method,
        route: safeApiRoute(request.url),
        status,
        elapsedMs: Date.now() - started,
        reason,
      }),
    )
  function failure(status, reason) {
    writeLog(status, reason)
    if (response.destroyed || response.writableEnded) return
    if (response.headersSent) {
      response.destroy()
      return
    }
    response.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    response.end(
      JSON.stringify({
        code: 'TUNNEL_REQUEST_FAILED',
        message:
          status === 413
            ? '上传内容超过请求上限'
            : '连接暂时不稳定，稍后重试即可。已经保存的内容不会丢失。',
        requestId,
      }),
    )
  }
  if (Number(request.headers['content-length'] || 0) > maxBodyBytes) {
    request.resume()
    failure(413, 'body-limit')
    return
  }
  const headers = Object.fromEntries(
    Object.entries(request.headers).filter(
      ([key]) =>
        !hopHeaders.has(key) && !key.startsWith('x-forwarded-') && !key.startsWith('x-between-'),
    ),
  )
  headers.host = backend.host
  headers['x-request-id'] = requestId
  // 公网输入不能伪装成本机管理配置请求。
  headers['x-between-proxy'] = 'tunnel'
  const readable =
    ['GET', 'HEAD'].includes(request.method) &&
    !request.headers['content-length'] &&
    !request.headers['transfer-encoding']
  let upstream,
    finished = false,
    attempts = 0,
    received = 0,
    timer
  const timeout =
    request.url?.split('?')[0] === '/api/media' && request.method === 'POST' ? 120000 : 30000
  const finish = () => {
    if (!finished) {
      finished = true
      clearTimeout(timer)
    }
  }
  response.on('finish', finish)
  response.on('close', () => {
    finish()
    upstream?.destroy()
  })
  request.on('aborted', () => {
    finish()
    upstream?.destroy()
  })
  function connect() {
    if (finished || response.destroyed) return
    attempts++
    upstream = httpRequest(
      {
        hostname: backend.hostname,
        port: backend.port,
        method: request.method,
        path: request.url,
        headers,
        agent,
      },
      (result) => {
        if (finished || response.destroyed) {
          result.destroy()
          return
        }
        response.writeHead(
          result.statusCode || 502,
          Object.fromEntries(
            Object.entries(result.headers).filter(([key]) => !hopHeaders.has(key)),
          ),
        )
        writeLog(result.statusCode || 502, attempts > 1 ? 'read-reconnected' : 'upstream-response')
        result.on('error', () => {
          finish()
          response.destroy()
        })
        result.pipe(response)
      },
    )
    upstream.on('error', () => {
      if (finished || response.destroyed) return
      if (readable && attempts < 2 && !response.headersSent) {
        setTimeout(connect, 200)
        return
      }
      finish()
      failure(502, 'upstream-connect')
    })
    if (readable) upstream.end()
    else request.pipe(upstream)
  }
  timer = setTimeout(() => {
    finish()
    failure(504, 'upstream-timeout')
    upstream?.destroy()
  }, timeout)
  request.on('data', (chunk) => {
    received += chunk.length
    if (received > maxBodyBytes && !finished) {
      finish()
      failure(413, 'body-limit')
      request.unpipe(upstream)
      upstream?.destroy()
      request.resume()
    }
  })
  connect()
}
