import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { root, run, mysql, readEnv, waitReady, capture, processFor } from './release-common.mjs'
import { createEnv } from './create-release-env.mjs'
import { backup } from './release-backup.mjs'
import { restore } from './release-restore.mjs'
import { cleanMedia } from './release-media-clean.mjs'

const directory = resolve(root, 'runtime/rc')
await mkdir(directory, { recursive: true })
const source = { project: 'between-rc-check', envFile: resolve(directory, 'smoke.env') }
const target = { project: 'between-restore-check-' + Date.now(), envFile: resolve(directory, 'restore.env') }
try { await createEnv(source.envFile, 18088, false) } catch (error) { if (error.code !== 'EEXIST') throw error }
try { await createEnv(target.envFile, 18089, false) } catch (error) { if (error.code !== 'EEXIST') throw error }
const env = await readEnv(source.envFile)
const targetEnv = await readEnv(target.envFile)
for (const key of ['MAVEN_IMAGE','JAVA_IMAGE','NODE_IMAGE','NGINX_IMAGE','MYSQL_IMAGE','ARCHIVE_IMAGE']) if (env[key]) targetEnv[key] = env[key]
await writeFile(target.envFile, Object.entries(targetEnv).map(([key, value]) => key + '=' + value).join(String.fromCharCode(10)) + String.fromCharCode(10), { mode: 0o600 })
const before = await capture(processFor('docker', ['inspect', '--format', '{{.Id}} {{.State.StartedAt}}', 'mysql']))
const results = []
function record(name) { results.push(name); console.log('通过：' + name) }
function client(port) {
  let cookie = ''
  const request = async (path, method = 'GET', body, headers = {}) => {
    const response = await fetch('http://127.0.0.1:' + port + path, { method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? body instanceof FormData ? body : JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000), redirect: 'manual' })
    const next = response.headers.getSetCookie().find(value => value.startsWith('JSESSIONID='))
    if (next) cookie = next.split(';')[0]
    return response
  }
  return { request, async write(path, method, body) {
    const csrf = await (await request('/api/auth/csrf')).json()
    return request(path, method, body, { [csrf.headerName]: csrf.token })
  } }
}

await run(source, ['up', '-d', '--no-build', '--wait', '--wait-timeout', '180'])
await waitReady(source)
const account = client(18088)
const anonymous = client(18088)
assert.deepEqual(await (await anonymous.request('/api/auth/config')).json(), { demo: false, registrationMode: 'INVITE_ONLY' })
assert.equal((await anonymous.request('/api/posts')).status, 401)
const staticPage = await anonymous.request('/')
assert.equal(staticPage.status, 200)
assert.ok(staticPage.headers.get('content-security-policy')?.includes("default-src 'self'"))
assert.equal((await anonymous.request('/api/health/ready')).status, 200)
record('生产配置、邀请制、匿名权限、CSP 和健康探针')
const grants = await run(source, ['exec', '-T', 'database', 'sh', '-c', 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysql -uzhijian_app --batch --skip-column-names -e "SHOW GRANTS"'])
assert.ok(grants.includes('SELECT, INSERT, UPDATE, DELETE'))
assert.ok(!grants.includes('ALL PRIVILEGES'))
record('应用仅 DML，迁移使用独立账号')
assert.equal((await account.write('/api/auth/login', 'POST', { username: env.BOOTSTRAP_USERNAME, password: env.BOOTSTRAP_PASSWORD })).status, 200)
const form = new FormData()
form.append('file', new Blob([await readFile(resolve(root, 'frontend/public/images/coast.jpg'))], { type: 'image/jpeg' }), 'coast.jpg')
const uploaded = await account.write('/api/media', 'POST', form)
assert.equal(uploaded.status, 200)
const image = await uploaded.json()
const created = await account.write('/api/posts', 'POST', { kind: 'NOTE', visibility: 'SELF', title: '部署与恢复演练',
  body: '独立容器里的测试记录。', timeLabel: '', location: '', linkUrl: '', mediaIds: [image.id] })
assert.equal(created.status, 200)
const post = await created.json()
const share = await account.write('/api/posts/' + post.id + '/publish-public', 'POST', { revision: 0, confirmed: true })
assert.equal(share.status, 200)
const path = (await share.json()).path.replace('/share/', '/api/public/posts/')
const visible = await anonymous.request(path)
assert.equal(visible.status, 200)
assert.ok(visible.headers.get('cache-control').includes('no-store'))
const photo = (await visible.json()).images[0]
const original = Buffer.from(await (await anonymous.request(photo.url)).arrayBuffer())
const hash = buffer => createHash('sha256').update(buffer).digest('hex')
record('Nginx 后实际登录、上传、私密发布及主动公开图片')
await run(source, ['restart', 'backend'])
await waitReady(source)
assert.equal((await account.request('/api/posts')).status, 401)
assert.equal((await account.write('/api/auth/login', 'POST', { username: env.BOOTSTRAP_USERNAME, password: env.BOOTSTRAP_PASSWORD })).status, 200)
assert.equal((await account.request('/api/posts/' + post.id)).status, 200)
record('重启后内容持久化，旧会话失效')
await run(source, ['run', '--rm', '--no-deps', '-T', 'archive', 'printf orphan > /media/orphan-test.jpg; touch -t 202001010000 /media/orphan-test.jpg'])
assert.equal(await cleanMedia(source), 1)
assert.equal(await cleanMedia(source, true), 1)
assert.equal(await cleanMedia(source), 0)
record('孤立文件维护默认只检查，明确执行后只删除无引用旧图')
const backupPath = await backup({ ...source, output: resolve(directory, 'backups', String(Date.now())) })
await run(target, ['up', '-d', '--no-build', '--wait', '--wait-timeout', '120', 'database'])
await restore({ ...target, backup: backupPath })
await run(target, ['up', '-d', '--no-build', '--wait', '--wait-timeout', '180'])
await waitReady(target)
const restored = client(18089)
assert.equal((await restored.write('/api/auth/login', 'POST', { username: env.BOOTSTRAP_USERNAME, password: env.BOOTSTRAP_PASSWORD })).status, 200)
assert.equal((await restored.request('/api/posts/' + post.id)).status, 200)
const recovered = Buffer.from(await (await restored.request(photo.url)).arrayBuffer())
assert.equal(hash(recovered), hash(original))
// 同时确认恢复卷可写，避免只能读旧图片却无法继续上传。
const recoveredForm = new FormData(); recoveredForm.append('file', new Blob([original], { type: 'image/jpeg' }), 'restored.jpg')
assert.equal((await restored.write('/api/media', 'POST', recoveredForm)).status, 200)
record('空新环境恢复账号、记录和公开图片，图片哈希一致，恢复后可继续上传')
await run(target, ['stop', 'backend'])
const postCount = await mysql(target, 'SELECT COUNT(*) FROM post')
await assert.rejects(restore({ ...target, backup: backupPath }), /目标已有表/)
assert.equal(await mysql(target, 'SELECT COUNT(*) FROM post'), postCount)
record('拒绝覆盖非空数据库，原恢复内容保留')
const after = await capture(processFor('docker', ['inspect', '--format', '{{.Id}} {{.State.StartedAt}}', 'mysql']))
assert.equal(after, before)
record('共享 MySQL 容器与启动时间保持不变')
await writeFile(resolve(directory, 'release-report.json'), JSON.stringify({ date: new Date().toISOString(), results,
  schema: await mysql(source, 'SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1'), backup: backupPath }, null, 2))
await run(target, ['stop'])
await run(source, ['stop'])
console.log('上线演练结束，两个隔离项目已停止，卷与备份保留供复核。')
