import { createReadStream } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createGunzip } from 'node:zlib'
import { options, run, compose, capture, verifyProject, verifyBackup, mysql, pipeIn } from './release-common.mjs'
import { pipeline } from 'node:stream/promises'

export async function restore(settings) {
  if (!settings.project.startsWith('between-restore-') || !settings.backup) throw new Error('恢复必须指定 between-restore- 开头的新项目及 --backup 目录，禁止覆盖原部署')
  const directory = resolve(settings.backup)
  const manifest = await verifyBackup(directory)
  await verifyProject(settings)
  if (await run(settings, ['ps', '--status', 'running', '-q', 'backend'])) throw new Error('恢复前必须停止目标项目后端')
  const count = await mysql(settings, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'zhijian_db'")
  if (count !== '0') throw new Error('恢复只允许空数据库，目标已有表，已拒绝覆盖')
  const archiveArgs = ['run', '--rm', '--no-deps', '-T', 'archive']
  const occupied = await run(settings, [...archiveArgs, 'find /media -mindepth 1 -print -quit'])
  if (occupied) throw new Error('目标图片卷不为空，已拒绝覆盖')
  // 拒绝路径穿越、子目录、软链接和其他文件类型，只恢复私有图片的扁平目录。
  const inspect = compose(settings, [...archiveArgs, 'tar -tvzf -'], 'pipe')
  const listing = capture(inspect, 10 * 1024 * 1024)
  await pipeline(createReadStream(resolve(directory, 'media.tar.gz')), inspect.stdin)
  for (const line of (await listing).split(String.fromCharCode(10)).filter(Boolean)) {
    if (!line.startsWith('-') && !line.startsWith('d')) throw new Error('图片归档含链接或特殊文件，拒绝恢复')
    const name = line.trim().split(/\s+/).at(-1)
    if (!(name === './' && line.startsWith('d')) && !/^\.\/[A-Za-z0-9-]+\.(jpg|png)$/.test(name)) throw new Error('图片归档路径不符合私有存储约定')
  }
  await pipeIn(resolve(directory, 'database.sql.gz'), compose(settings, ['exec', '-T', 'database', 'sh', '-c',
    'MYSQL_PWD="$DB_MIGRATION_PASSWORD" exec mysql -uzhijian_migrate --database=zhijian_db'], 'pipe'), createGunzip())
  const uid = await run(settings, ['run', '--rm', '--no-deps', '-T', '--entrypoint', 'id', 'backend', '-u'])
  const gid = await run(settings, ['run', '--rm', '--no-deps', '-T', '--entrypoint', 'id', 'backend', '-g'])
  if (!/^[0-9]+$/.test(uid) || !/^[0-9]+$/.test(gid)) throw new Error('无法核对应用容器运行身份')
  await pipeIn(resolve(directory, 'media.tar.gz'), compose(settings, [...archiveArgs,
    'set -e; tar -C /media -xzf - --no-same-owner; chown -R "$1:$2" /media', 'restore', uid, gid], 'pipe'))
  const version = await mysql(settings, 'SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1')
  if (version !== manifest.schemaVersion) throw new Error('恢复后的迁移版本与备份清单不符，请保留环境排查')
  console.log('已恢复到独立空环境：' + settings.project + '，数据库版本 ' + version)
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await restore(options(process.argv.slice(2)))
