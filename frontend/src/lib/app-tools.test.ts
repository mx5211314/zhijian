import { describe, expect, it } from 'vitest'
import { appToolGroups, appToolShortcuts, filterAppTools } from './app-tools'

describe('功能导航减负', () => {
  it('六个快捷入口全部来自工具目录，原来十六个功能仍保留', () => {
    const tools = appToolGroups.flatMap((group) => group.tools)
    expect(appToolShortcuts).toHaveLength(6)
    expect(new Set(tools.map((tool) => tool.path)).size).toBe(tools.length)
    expect(tools.map((tool) => tool.path)).toEqual(
      expect.arrayContaining([
        '/saved',
        '/drafts',
        '/memories/timeline',
        '/memory-books',
        '/capsules',
        '/relationships',
        '/circle-todos',
        '/draft-collaborations',
        '/data-export',
        '/data-migration',
        '/trash',
        '/preservation',
        '/security',
        '/community-safety',
        '/discover',
        '/help',
      ]),
    )
    for (const tool of appToolShortcuts) expect(tools).toContain(tool)
  })
  it('搜索用途、分组或标题，空输入显示全部，未命中不显示空分组', () => {
    expect(filterAppTools('  ')).toEqual(appToolGroups)
    expect(filterAppTools('备份').flatMap((group) => group.tools)).toHaveLength(4)
    expect(
      filterAppTools('草稿')
        .flatMap((group) => group.tools)
        .map((tool) => tool.path),
    ).toContain('/drafts')
    expect(filterAppTools('不存在的工具')).toEqual([])
  })
})
