import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { options, run, verifyProject, mysql, waitReady } from './release-common.mjs'

export async function cleanMedia(settings, apply = false) {
  await verifyProject(settings)
  const active = (await run(settings, ['ps', '--status', 'running', '-q', 'backend'])).length > 0
  try {
    if (active) await run(settings, ['stop', 'backend'])
    const expiredCondition = "post_id IS NULL AND cover_circle_id IS NULL AND avatar_user_id IS NULL AND profile_cover_user_id IS NULL AND capsule_entry_id IS NULL AND memory_call_submission_id IS NULL AND created_at < UTC_TIMESTAMP() - INTERVAL 7 DAY AND NOT EXISTS (SELECT 1 FROM draft_media d WHERE d.media_id = media_asset.id)"
    const expiredKeys = new Set((await mysql(settings, 'SELECT storage_key FROM media_asset WHERE ' + expiredCondition)).split(String.fromCharCode(10)).filter(Boolean))
    const retained = new Set((await mysql(settings, 'SELECT storage_key FROM media_asset')).split(String.fromCharCode(10)).filter(key => !expiredKeys.has(key)))
    const args = ['run', '--rm', '--no-deps', '-T', 'archive']
    const listing = await run(settings, [...args, 'find /media -maxdepth 1 -type f -mtime +7 -print'])
    const candidates = listing.split(String.fromCharCode(10)).filter(Boolean).filter(path => {
      const name = path.slice('/media/'.length)
      return path.startsWith('/media/') && /^[A-Za-z0-9-]+\.(jpg|png)$/.test(name) && !retained.has(name)
    })
    if (apply) {
      // 只移除超过七天且不属于记录或任何草稿的暂存元数据，日用量累计仍保留。
      await mysql(settings, 'DELETE FROM media_asset WHERE ' + expiredCondition)
      for (let index = 0; index < candidates.length; index += 100) {
        await run(settings, [...args, 'rm -f -- "$@"', 'cleanup', ...candidates.slice(index, index + 100)])
      }
    }
    console.log((apply ? '已清理' : '仅检查，未删除') + '：无记录或草稿引用的过期暂存 ' + expiredKeys.size + ' 条，过期无引用文件 ' + candidates.length + ' 个')
    return candidates.length
  } finally { if (active) { await run(settings, ['start', 'backend']); await waitReady(settings) } }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2)
  await cleanMedia(options(args.filter(value => value !== '--apply')), args.includes('--apply'))
}
