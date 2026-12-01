export type AnnouncementBlock = { kind: 'paragraph' | 'list'; lines: string[] }

/** 仅拆分纯文本段落和项目符号，正文始终由 Vue 转义，不解析 HTML。 */
export function announcementBlocks(body: string): AnnouncementBlock[] {
  const blocks: AnnouncementBlock[] = []
  let current: AnnouncementBlock | undefined
  for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim()
    if (!line) {
      current = undefined
      continue
    }
    const bullet = /^(?:[•·]\s*|[-*]\s+)(.+)$/.exec(line)
    const kind = bullet ? 'list' : 'paragraph'
    if (!current || current.kind !== kind) {
      current = { kind, lines: [] }
      blocks.push(current)
    }
    current.lines.push(bullet?.[1] ?? line)
  }
  return blocks
}
