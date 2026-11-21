import { mkdir, writeFile, stat } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createGzip } from 'node:zlib'
import { options, run, compose, verifyProject, mysql, pipeOut, hashFile, root, waitReady } from './release-common.mjs'

export async function backup(settings) {
  await verifyProject(settings)
  const output = resolve(settings.output || resolve(root, 'runtime/backups', new Date().toISOString().replaceAll(':', '-')))
  await mkdir(dirname(output), { recursive: true })
  await mkdir(output, { recursive: false, mode: 0o700 })
  const active = (await run(settings, ['ps', '--status', 'running', '-q', 'backend'])).length > 0
  try {
    if (active) await run(settings, ['stop', 'backend'])
    // 后端停止后数据库与私有图片共同冻结，不复制运行中的数据文件。
    await pipeOut(compose(settings, ['exec', '-T', 'database', 'sh', '-c',
      'MYSQL_PWD="$DB_MIGRATION_PASSWORD" exec mysqldump -uzhijian_migrate --single-transaction --no-tablespaces --set-gtid-purged=OFF --skip-add-locks --skip-lock-tables --databases zhijian_db']),
      resolve(output, 'database.sql.gz'), createGzip())
    await pipeOut(compose(settings, ['run', '--rm', '--no-deps', '-T', 'archive', 'tar -C /media -czf - .']), resolve(output, 'media.tar.gz'))
    const files = []
    for (const name of ['database.sql.gz', 'media.tar.gz']) files.push({ name, bytes: (await stat(resolve(output, name))).size, sha256: await hashFile(resolve(output, name)) })
    const version = await mysql(settings, 'SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1')
    await writeFile(resolve(output, 'manifest.json'), JSON.stringify({ format: 1, createdAt: new Date().toISOString(),
      database: 'zhijian_db', schemaVersion: version, sourceProject: settings.project, files }, null, 2) + String.fromCharCode(10), { flag: 'wx', mode: 0o600 })
    console.log('已完成数据库与图片备份：' + output)
    return output
  } finally {
    if (active) { await run(settings, ['start', 'backend']); await waitReady(settings) }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await backup(options(process.argv.slice(2)))
