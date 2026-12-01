# 管理后台运行概览

设计与接口更新：2026-11-27。入口沿用 `/admin`，在公告管理之前显示运行概览；公告编辑、邮件服务、反馈与运维入口继续使用现有功能。

## 功能与统计口径

- 账号：当前 `app_user` 总数。圈子：全部圈子，并列出正常和归档数量。只返回总数，不返回账号列表、圈子名称或私密内容。
- 待处理申请：全站状态为 `PENDING`、圈子正常、邀请未撤销且未过期的入圈申请数量。历史、过期和失效申请不计入。这里仅显示站点数量，具体审核仍由原圈子管理员处理。
- 存储：复用运维模块对私有媒体目录的实际文件统计，包括图片、附件和其他文件，显示测量时间。配置了站点配额时显示配额与剩余额度，否则明确显示所在磁盘容量和磁盘剩余空间；文件占比不能表述为整个磁盘使用率。数据库和运维备份不包含在媒体用量中。
- 最近错误：复用持久化故障记录，按 API / UPLOAD / MAIL 筛选，显示接口模板、固定错误码、请求编号与完整时间；旧日志不回填，保留期限沿用 30 天。
- 公告发布记录：按审计事件列出发布、撤回、历史补录；重新发布产生独立事件。事件时间为真实操作时间，公告功能日期单独显示。标题和状态来自公告当前值，不冒充历史正文快照。
- 管理员操作审计：查询现有 `admin_audit`，显示操作人、动作、目标编号与完整时间，可按动作筛选；涵盖公告、邮件开关、反馈与运维操作。正文、授权码、邮箱地址、密码、原始异常和本地路径不进入返回值。

## 接口

所有接口仅限 `AdminPolicy` 授权的站点管理员，每次请求重新校验。未登录为 401，普通成员和仅圈主为 403；站点管理员也不因此获得其他圈子的申请详情或审核权限。全部为只读 GET，不新增迁移，不修改历史迁移。

| 路径（统一前缀 `/api/admin/dashboard`） | 返回 |
| --- | --- |
| `/`（实际无尾斜杠） | `{ accounts, circles, activeCircles, archivedCircles, pendingRequests, publishedAnnouncements, draftAnnouncements, withdrawnAnnouncements, measuredAt }` |
| `/storage` | 现有 `OperationsContracts.Storage` |
| `/errors?cursor=&category=` | 现有 `Page<Fault>`，每页 30 条；category 为空或 API / UPLOAD / MAIL |
| `/publications?cursor=&action=` | `{items,nextCursor}`，每页 20 条；action 为空或 ANNOUNCEMENT_PUBLISH / ANNOUNCEMENT_WITHDRAW / ANNOUNCEMENT_HISTORY_IMPORT |
| `/audits?cursor=&action=` | `{items,nextCursor}`，每页 20 条；action 为空或 1–40 位大写字母/下划线操作码 |

公告事件包含 `{id, actorId, actorName, announcementId, title, currentStatus, occurredOn, historical, action, createdAt}`。审计包含 `{id, actorId, actorName, announcementId, targetId, action, createdAt}`。游标为最后一条记录的正整数 ID，按 ID 倒序，非法游标/筛选为 400。`nextCursor` 为空表示结束。

统计、存储和列表独立加载、失败可分别重试；失败显示未知状态，不显示为 0。翻页失败保留现有记录和游标；筛选切换后忽略旧响应。收到 401/403、切换账号或卸载后清空管理数据，迟到的请求不能重新显示。刷新重新取真实数据，不进行自动发布或其他写入。

## 验证要求

后端覆盖匿名/成员/圈主/授权撤销、有效申请数量、事件时间与分页筛选、返回字段脱敏和存储聚合；前端覆盖独立失败重试、迟到响应与权限失效。浏览器核对 320px、390px、430px、1440px 的文字、触摸目标、筛选翻页和横向溢出，并运行前端构建、后端测试。验证在独立构建目录、数据库和端口执行。
