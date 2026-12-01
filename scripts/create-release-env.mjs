import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function createEnv(path, port = 8088, secure = true) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('端口需在 1024–65535 之间')
  const secret = () => randomBytes(24).toString('hex')
  await mkdir(dirname(resolve(path)), { recursive: true })
  await writeFile(path, [
    '# 随机生成的本地部署配置，禁止提交或转发。',
    'DB_PASSWORD=' + secret(), 'DB_MIGRATION_PASSWORD=' + secret(),
    'MYSQL_ROOT_PASSWORD=' + secret(), 'BOOTSTRAP_USERNAME=owner',
    'BOOTSTRAP_PASSWORD=' + secret(), 'SESSION_COOKIE_SECURE=' + secure,
    'BETWEEN_SECURITY_ENCRYPTION_KEY=' + randomBytes(32).toString('base64'),
    'HTTP_PORT=' + port, 'BETWEEN_MODERATOR_IDS=', '',
  ].join('\n'), { flag: 'wx', mode: 0o600 })
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const path = resolve(process.argv[2] || '.env')
  await createEnv(path)
  console.log('已生成部署配置：' + path + '；密码只保存在文件中，没有回显。')
}
