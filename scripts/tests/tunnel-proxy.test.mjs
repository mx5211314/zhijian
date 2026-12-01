import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { proxyApi, safeApiRoute } from '../../frontend/tunnel-proxy.mjs'

async function serve(server) { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return new URL('http://127.0.0.1:' + server.address().port) }
async function close(server) { server.closeAllConnections(); await new Promise(done => server.close(done)) }
test('临时读取断连重连一次，写入失败不重复提交', async () => {
  let reads = 0, writes = 0
  const upstream = createServer((req, res) => {
    if (req.method === 'GET') { reads++; if (reads === 1) { req.socket.destroy(); return }; res.end('ok') }
    else { writes++; req.socket.destroy() }
  })
  const target = await serve(upstream)
  const logs = []
  const entry = createServer((req, res) => proxyApi(req, res, target, line => logs.push(JSON.parse(line))))
  const origin = await serve(entry)
  try {
    const read = await fetch(new URL('/api/circles', origin))
    assert.equal(read.status, 200); assert.equal(await read.text(), 'ok'); assert.equal(reads, 2)
    assert.ok(logs.some(log => log.reason === 'read-reconnected'))
    const write = await fetch(new URL('/api/posts', origin), { method: 'POST', body: 'private content' })
    assert.equal(write.status, 502); const body = await write.json()
    assert.match(body.message, /连接暂时不稳定/); assert.match(body.requestId, /^[0-9a-f-]{36}$/); assert.equal(writes, 1)
    assert.ok(logs.every(log => !JSON.stringify(log).includes('private content')))
  } finally { await close(entry); await close(upstream) }
})
test('代理保留 Cookie、鉴权响应和 CSRF，覆盖外部伪造本机标记', async () => {
  let headers
  const upstream = createServer((req, res) => { headers = req.headers; res.writeHead(403, { 'Set-Cookie': 'JSESSIONID=private; HttpOnly' }); res.end('denied') })
  const target = await serve(upstream)
  const entry = createServer((req, res) => proxyApi(req, res, target, () => {})), origin = await serve(entry)
  try {
    const response = await fetch(new URL('/api/admin/mail', origin), { method: 'PUT', headers: { 'X-Between-Proxy': 'local', 'Cookie': 'JSESSIONID=private', 'X-CSRF-TOKEN': 'csrf-private' }, body: '{}' })
    assert.equal(response.status, 403); assert.ok(response.headers.getSetCookie().length)
    assert.equal(headers['x-between-proxy'], 'tunnel'); assert.equal(headers.cookie, 'JSESSIONID=private'); assert.equal(headers['x-csrf-token'], 'csrf-private')
    assert.match(headers['x-request-id'], /^[0-9a-f-]{36}$/)
  } finally { await close(entry); await close(upstream) }
})
test('脱敏路由不记邀请令牌、媒体标识或查询条件', () => {
  assert.equal(safeApiRoute('/api/invitations/very-private-token/accept?password=secret'), '/api/invitations/:token/accept')
  assert.equal(safeApiRoute('/api/media/uuid-of-photo'), '/api/media/:id')
  assert.equal(safeApiRoute('/api/circles/3/activities/7?search=private'), '/api/circles/:id/activities/:id')
  assert.equal(safeApiRoute('/api/unknown/secret?email=x@example.com'), '/api/<unmapped>')
})
