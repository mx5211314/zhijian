import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join, sep } from 'node:path'
import { createEnv } from '../create-release-env.mjs'
import { options, readEnv, verifyBackup, hashFile } from '../release-common.mjs'
import { restore } from '../release-restore.mjs'

async function temporary(run) {
  const directory = await mkdtemp(join(tmpdir(), 'between-release-tools-'))
  try { await run(directory) }
  finally {
    // 递归删除前限定本次创建的临时目录，不能根据外部输入清理路径。
    assert.ok(resolve(directory).startsWith(resolve(tmpdir()) + sep + 'between-release-tools-'))
    await rm(directory, { recursive: true })
  }
}
test('过期媒体清理排除已用头像和圈子封面', async () => {
  const source = await readFile(new URL('../release-media-clean.mjs', import.meta.url), 'utf8')
  assert.match(source, /post_id IS NULL AND cover_circle_id IS NULL AND avatar_user_id IS NULL/)
  assert.match(source, /profile_cover_user_id IS NULL/)
  assert.match(source, /capsule_entry_id IS NULL AND memory_call_submission_id IS NULL/)
  assert.match(source, /NOT EXISTS \(SELECT 1 FROM draft_media/)
})

test('随机环境文件不输出凭据且不覆盖已有配置', async () => temporary(async directory => {
  const path = join(directory, 'release.env')
  await createEnv(path)
  const env = await readEnv(path)
  assert.equal(env.SESSION_COOKIE_SECURE, 'true')
  assert.equal(Buffer.from(env.BETWEEN_SECURITY_ENCRYPTION_KEY, 'base64').length, 32)
  const values = ['DB_PASSWORD', 'DB_MIGRATION_PASSWORD', 'MYSQL_ROOT_PASSWORD', 'BOOTSTRAP_PASSWORD'].map(key => env[key])
  assert.equal(values.every(value => /^[a-f0-9]{48}$/.test(value)), true)
  assert.equal(new Set(values).size, 4)
  const before = await hashFile(path)
  await assert.rejects(createEnv(path), { code: 'EEXIST' })
  assert.equal(await hashFile(path), before)
}))
test('维护工具要求明确隔离项目，恢复拒绝原部署名称', async () => {
  assert.throws(() => options(['--project', 'mysql']))
  assert.throws(() => options(['--project', 'between-test', '--unknown', 'bad']))
  await assert.rejects(restore({ project: 'between-prod', backup: 'unused' }), /禁止覆盖原部署/)
})
test('备份校验能识别损坏和伪造的文件清单', async () => temporary(async directory => {
  const files = []
  for (const name of ['database.sql.gz', 'media.tar.gz']) {
    const path = join(directory, name); await writeFile(path, 'test')
    files.push({ name, bytes: 4, sha256: await hashFile(path) })
  }
  await writeFile(join(directory, 'manifest.json'), JSON.stringify({ format: 1, database: 'zhijian_db', files }))
  assert.equal((await verifyBackup(directory)).format, 1)
  await writeFile(join(directory, 'database.sql.gz'), 'tampered')
  await assert.rejects(verifyBackup(directory), /完整性检查失败/)
}))
