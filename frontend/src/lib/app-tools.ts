export type AppTool = {
  path: string
  title: string
  description: string
  icon: string
}

export type AppToolGroup = { title: string; tools: AppTool[] }

// 功能归属集中维护；快捷菜单与工具页共用入口，不因菜单减负删除功能。
export const appToolGroups: AppToolGroup[] = [
  {
    title: '我的记录',
    tools: [
      { path: '/saved', title: '我的收藏', description: '留下喜欢的故事', icon: 'bookmark' },
      { path: '/drafts', title: '我的草稿', description: '接着写未完成的记录', icon: 'draft' },
      {
        path: '/memories/timeline',
        title: '回忆时间轴',
        description: '按时间重新翻看',
        icon: 'clock',
      },
      {
        path: '/memory-books',
        title: '回顾与回忆册',
        description: '月度、年度与专题回顾',
        icon: 'book',
      },
      {
        path: '/capsules',
        title: '时间胶囊',
        description: '留给未来的一份心意',
        icon: 'hourglass',
      },
      {
        path: '/mood-journals',
        title: '心情与生活手记',
        description: '给每天的心情留个位置',
        icon: 'journal',
      },
    ],
  },
  {
    title: '朋友与协作',
    tools: [
      {
        path: '/circle-todos',
        title: '圈子待办中心',
        description: '一起完成的小计划',
        icon: 'check',
      },
      {
        path: '/draft-collaborations',
        title: '共同回忆协作',
        description: '与朋友接着写同一段回忆',
        icon: 'book',
      },
      {
        path: '/relationships',
        title: '关系档案',
        description: '重要的朋友与共同经历',
        icon: 'heart',
      },
      {
        path: '/discover',
        title: '发现公开分享',
        description: '看看作者主动公开的故事',
        icon: 'compass',
      },
    ],
  },
  {
    title: '备份与保管',
    tools: [
      {
        path: '/data-export',
        title: '个人数据导出',
        description: '带走自己的文字与照片',
        icon: 'download',
      },
      {
        path: '/data-migration',
        title: '导入与迁移',
        description: '把旧照片和记录接回来',
        icon: 'import',
      },
      { path: '/trash', title: '删除回收站', description: '找回最近误删的记录', icon: 'trash' },
      {
        path: '/preservation',
        title: '长期保存',
        description: '保存设置与账号生命周期',
        icon: 'archive',
      },
    ],
  },
  {
    title: '账号与帮助',
    tools: [
      { path: '/security', title: '账号安全', description: '密码、邮箱与登录设备', icon: 'shield' },
      {
        path: '/community-safety',
        title: '社区安全',
        description: '屏蔽名单与举报记录',
        icon: 'shield',
      },
      { path: '/help', title: '反馈与帮助', description: '使用说明与问题反馈', icon: 'help' },
    ],
  },
]

const shortcutPaths = [
  '/saved',
  '/drafts',
  '/memories/timeline',
  '/capsules',
  '/circle-todos',
  '/relationships',
]
export const appToolShortcuts = shortcutPaths.map((path) =>
  appToolGroups.flatMap((group) => group.tools).find((tool) => tool.path === path)!,
)

export function filterAppTools(value: string): AppToolGroup[] {
  const query = value.trim().toLocaleLowerCase('zh-CN')
  return appToolGroups
    .map((group) => ({
      ...group,
      tools: group.tools.filter(
        (tool) =>
          !query ||
          [group.title, tool.title, tool.description].some((text) =>
            text.toLocaleLowerCase('zh-CN').includes(query),
          ),
      ),
    }))
    .filter((group) => group.tools.length)
}
