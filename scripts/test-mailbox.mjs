import { createServer as createSmtpServer } from 'node:net'
import { createServer as createHttpServer } from 'node:http'

// 只由隔离 H2 E2E 启动，不读取真实凭据，不向外部地址发邮件，不写验证码日志。
export async function createTestMailbox({ httpPort = 18084, captureNotifications = false } = {}) {
  const messages = []
  const sockets = new Set()
  const smtp = createSmtpServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    let buffer = '', data = [], inData = false, recipients = []
    socket.setTimeout(15000, () => socket.destroy())
    socket.write('220 localhost Between Test SMTP\r\n')
    socket.on('error', () => {})
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      if (buffer.length > 65536) return socket.destroy()
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).replace(/\r$/, '')
        buffer = buffer.slice(index + 1)
        if (inData) {
          if (line === '.') {
            inData = false
            const raw = data.join('\n')
            const split = raw.indexOf('\n\n')
            const headers = split >= 0 ? raw.slice(0, split) : ''
            let content = split >= 0 ? raw.slice(split + 2) : raw
            // JavaMail 会按正文比例选择 MIME 编码，测试收件箱按真实编码解码。
            if (/Content-Transfer-Encoding:\s*base64/i.test(headers)) {
              content = Buffer.from(content.replace(/\s/g, ''), 'base64').toString('utf8')
            } else if (/Content-Transfer-Encoding:\s*quoted-printable/i.test(headers)) {
              content = Buffer.from(content.replace(/=\n/g, '').replace(/=([a-f0-9]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1').toString('utf8')
            }
            const code = content.match(/Verification code:\s*(\d{6})/)?.[1]
            if (code) for (const address of recipients) messages.push({ address: address.toLowerCase(), code, receivedAt: Date.now() })
            const count = captureNotifications ? content.match(/^你有 ([0-9]+) 条尚未查看的新消息。/m)?.[1] : undefined
            if (count) for (const address of recipients) messages.push({ address: address.toLowerCase(), kind: 'notification', count: Number(count), receivedAt: Date.now() })
            while (messages.length > 100) messages.shift()
            data = []; recipients = []
            socket.write('250 2.0.0 accepted for local test\r\n')
          } else {
            data.push(line)
            if (data.join('\n').length > 65536) return socket.destroy()
          }
          continue
        }
        if (/^(EHLO|HELO) /i.test(line)) socket.write('250-localhost\r\n250-8BITMIME\r\n250 SIZE 65536\r\n')
        else if (/^MAIL FROM:/i.test(line)) { recipients = []; socket.write('250 OK\r\n') }
        else if (/^RCPT TO:/i.test(line)) {
          const address = line.match(/<([^>]+)>/)?.[1]
          if (!address || !address.endsWith('.test')) socket.write('550 only test recipients accepted\r\n')
          else { recipients.push(address); socket.write('250 OK\r\n') }
        } else if (/^DATA$/i.test(line)) { inData = true; data = []; socket.write('354 End data with <CRLF>.<CRLF>\r\n') }
        else if (/^RSET$/i.test(line)) { data = []; recipients = []; socket.write('250 OK\r\n') }
        else if (/^NOOP$/i.test(line)) socket.write('250 OK\r\n')
        else if (/^QUIT$/i.test(line)) socket.end('221 Bye\r\n')
        else socket.write('500 unsupported test command\r\n')
      }
    })
  })
  const http = createHttpServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    response.setHeader('Cache-Control', 'no-store')
    if (request.method !== 'GET' || url.pathname !== '/messages') { response.writeHead(404); response.end(); return }
    const email = (url.searchParams.get('email') ?? '').toLowerCase()
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ messages: messages.filter((message) => message.address === email) }))
  })
  async function listen(server, port) {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  }
  try { await listen(smtp, 0); await listen(http, httpPort) }
  catch (error) { smtp.close(); http.close(); throw error }
  return {
    smtpPort: smtp.address().port,
    close() { for (const socket of sockets) socket.destroy(); smtp.close(); http.closeAllConnections(); http.close(); messages.length = 0 },
  }
}
