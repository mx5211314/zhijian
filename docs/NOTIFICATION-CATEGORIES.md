# 通知分类 · 2026-11-27

## 设计

通知中心提供七个主要入口：评论与回复、@提及、共同回忆补充、活动报名、入圈申请、系统公告、账号安全。现有活动与纪念日、时间胶囊、共享物品入口继续保留，历史链接 `tab=responses` 继续显示全部朋友互动。默认仍显示系统公告。

- 评论与回复合并 COMMENT、REPLY；@提及只含 MENTION（正文、评论及补充中的提及）；共同回忆补充只含 CONTRIBUTION。同一条通知只计入一个分类。
- 分类在后端权限过滤后、分页之前筛选，每页 24 条，未读数统计该分类全部可见记录，不能仅筛选首屏数据。游标及已读操作沿用原接口。
- 评论、提及、共同补充使用现有合并回应组件：分类先过滤再按记录、日期及互动语义合并，组列表每页 24 组，展开明细每页 24 条；未读数保留实际通知条数。活动报名使用独立逐条列表。
- 活动报名显示朋友向发起人提交或修改的参加、待定、不参加以及撤回消息。相同状态重复提交不重复通知；不通知本人。沿用 occasion_notice，与报名变更在同一事务中写入；无需数据库迁移。原活动与纪念日列表在 LIMIT 前排除报名消息，避免报名记录挤掉旧提醒。
- 报名通知只有仍在同圈的发起人可读；报名者退圈、被移除或双向屏蔽后隐藏。保留现有圈子权限、CSRF、归档限制。
- 入圈申请沿用待审核与本人申请结果，系统公告沿用公告时间线，账号安全复用最近 90 天安全记录和已读操作，仅本人可见。提醒偏好不删除分类内容，安全提醒继续不受圈子免打扰影响。
- 分类切换、离页、退出账号时中止并隔离旧请求；首次加载失败可重试，加载更多失败保留旧列表和游标。已读仅提交当前分类已加载的 ID，进行中的请求不能把后来到达的通知误标已读。
- 分类按钮使用现有排版、可换行及 aria-pressed，不拆分中文标签；手机和大字模式不横向溢出。

## 接口

全部要求登录，写接口沿用 CSRF。

| 方法 / 路径 | 输入 | 输出 |
| --- | --- | --- |
| GET `/api/notifications/page` | 原 cursor；新增可选 category=`comments|mentions|contributions` | 原 `{items,nextCursor,unreadCount}`，指定 category 时仅返回对应分类；不传保持兼容；未知分类 400 |
| GET `/api/notifications/categories` | 无 | `{comments,mentions,contributions,activities}`，按当前可读权限计算完整未读数 |
| GET `/api/notifications/groups/page` | 原 cursor；可选 category=`comments|mentions|contributions` | 分类内合并组分页，未读数按原始通知条数统计 |
| GET `/api/notifications/groups/{id}/items` | 原 cursor；同一 category | 对应分类内的组明细分页，展开不自动已读 |
| GET `/api/occasion-notices/registrations` | 原 cursor | `{items,nextCursor,unreadCount}`，报名通知独立分页，每页 24 条 |
| PUT `/api/notifications/read` | 原 `{ids}`，至多 80 条 | 仅标记本人当前可读通知，不扩大已读范围 |
| GET `/api/occasion-notices` | 原接口 | 继续只返回活动与纪念日提醒；报名消息通过 registrations 独立读取 |
| GET `/api/auth/security/events` | 原 cursor | 复用安全操作记录分页 |
| GET `/api/auth/security/summary` | 无 | 复用安全提醒未读数 |

前端链接使用 `tab=comments|mentions|contributions|activities|requests|announcements|security`。扩展入口沿用 `occasions|capsules|items`。

## 验收范围

验证分类分页超过一页、完整未读统计、非法参数、评论与回复合并、不同来源提及、分类已读隔离、退圈与屏蔽不可见、报名重复提交与撤回、安全记录账号隔离、快速切换与失败重试、手机排版。验证使用独立构建目录、独立端口及测试内存库，避免并行构建相互覆盖，不改开发数据库和现有运行服务。

最终本地结果及验证边界见 `docs/NOTIFICATION-CATEGORIES-ACCEPTANCE.md`。
