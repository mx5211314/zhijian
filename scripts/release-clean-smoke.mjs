import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { root, run, mysql, readEnv, waitReady } from './release-common.mjs'
import { cleanMedia } from './release-media-clean.mjs'

// 使用已完成部署演练的隔离项目，验证过期暂存清理不会移除真实草稿或重置日配额。
const settings = { project: 'between-rc-check', envFile: resolve(root, 'runtime/rc/smoke.env') }
await run(settings, ['up', '-d', '--no-build', '--wait', '--wait-timeout', '180'])
try {
  await waitReady(settings)
  const env = await readEnv(settings.envFile)
  let cookie = ''
  async function request(path, method = 'GET', body, headers = {}) {
    const response = await fetch('http://127.0.0.1:18088' + path, { method,
      headers: { Cookie: cookie, ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined })
    const next = response.headers.getSetCookie().find(value => value.startsWith('JSESSIONID='))
    if (next) cookie = next.split(';')[0]
    return response
  }
  async function write(path, body) {
    const csrf = await (await request('/api/auth/csrf')).json()
    return request(path, 'POST', body, { [csrf.headerName]: csrf.token })
  }
  assert.equal((await write('/api/auth/login', { username: env.BOOTSTRAP_USERNAME, password: env.BOOTSTRAP_PASSWORD })).status, 200)
  const imageIds = []
  for (let index = 0; index < 2; index++) {
    const data = new FormData(); data.append('file', new Blob([await readFile(resolve(root, 'frontend/public/images/coast.jpg'))], { type: 'image/jpeg' }), 'coast.jpg')
    const response = await write('/api/media', data); assert.equal(response.status, 200)
    imageIds.push((await response.json()).id)
  }
  const draft = await write('/api/drafts', { kind: 'NOTE', visibility: 'SELF', title: '维护时应保留的草稿', body: '尚未发布',
    timeLabel: '', location: '', linkUrl: '', mediaIds: [imageIds[1]], revision: 0 })
  assert.equal(draft.status, 200)
  await run(settings, ['stop', 'backend'])
  for (const id of imageIds) assert.match(id, /^[a-f0-9-]{36}$/)
  await mysql(settings, "UPDATE media_asset SET created_at = '2020-01-01 00:00:00' WHERE id IN ('" + imageIds.join("','") + "')")
  const keys = (await mysql(settings, "SELECT storage_key FROM media_asset WHERE id IN ('" + imageIds.join("','") + "')")).split(String.fromCharCode(10))
  assert.ok(keys.every(key => /^[a-f0-9-]{36}\.jpg$/.test(key)))
  await run(settings, ['run', '--rm', '--no-deps', '-T', 'archive', 'touch -t 202001010000 "$@"', 'aging', ...keys.map(key => '/media/' + key)])
  const before = await mysql(settings, 'SELECT SUM(image_count) FROM upload_day_usage')
  assert.equal(await cleanMedia(settings), 1)
  assert.equal(await mysql(settings, "SELECT COUNT(*) FROM media_asset WHERE id = '" + imageIds[0] + "'"), '1')
  assert.equal(await cleanMedia(settings, true), 1)
  assert.equal(await mysql(settings, "SELECT COUNT(*) FROM media_asset WHERE id = '" + imageIds[0] + "'"), '0')
  assert.equal(await mysql(settings, "SELECT COUNT(*) FROM media_asset WHERE id = '" + imageIds[1] + "'"), '1')
  assert.equal(await mysql(settings, 'SELECT SUM(image_count) FROM upload_day_usage'), before)
  assert.equal(await cleanMedia(settings), 0)
  await writeFile(resolve(root, 'runtime/rc/maintenance-report.json'), JSON.stringify({ passed: true, cases: [
    '默认检查不删除', '无记录和草稿引用的过期暂存可回收', '真实草稿照片仍保留', '日上传次数不因维护重置' ] }, null, 2))
  console.log('通过：过期暂存清理、草稿图片保护及日配额保留')
} finally { await run(settings, ['stop']) }
