# 圈子共同清单

## 设计与范围

- 圈子内新增「共同清单」页签，分为心愿清单 WISH 和准备清单 PREPARATION。名称、说明均由成员自定，不预置圈子分类。清单可以包含多个事项，每项有名称、备注、可选截止日期、认领人和待办 / 已完成状态。
- 当前成员均可建清单、添事项；事项创建人、清单创建人、圈主和管理员可编辑或移除事项。清单创建人及圈子管理者可编辑或移除清单。移除使用站内确认，软删除清单 / 事项，已发布回忆保留。
- 每项由一位当前成员自行认领；本人可释放，事项管理者可释放他人的认领，不能替别人强行认领。已认领事项由认领人或事项管理者完成 / 恢复待办；未认领事项任何当前成员均可完成。完成后仍显示认领，恢复待办保留认领。
- 截止时间采用日期（2000–2100 年），表示北京时间当日结束；允许过去日期并显示「已逾期」。完成时间存 UTC，留念日期默认取完成时的北京时间日期。
- 已完成事项可「留念并转为共同回忆」：成员手写感想、选择至多六张本人未使用照片，确认后手动发布一篇圈内 MEMORY，并绑定该事项。每项只关联一篇共同回忆，朋友可以在回忆里补充视角；完成操作本身不会发布内容。回忆已有链接后不再恢复待办，避免状态与回忆相矛盾。
- 照片复用既有上传预处理、所有权校验和受保护媒体接口。回忆与照片绑定及事项回写在同一事务完成；照片无效则整体回滚。后续回忆被删除、隐藏或因屏蔽不可见时不返回回忆编号，不绕过原记录权限。
- 列表每页 12 份清单，详情每页 30 项，可按全部 / 待办 / 已完成查看。统计与事项列表应用相同屏蔽规则。首次读取失败可重试，翻页失败保留已读内容和原游标；切圈、切清单和切筛选隔离迟到请求，401 / 403 / 404 清空旧内容。

## 权限、幂等和并发

- 所有接口逐次校验当前圈子成员资格及清单 / 事项的路径归属；圈外、退圈或双向屏蔽的内容返回 404。管理身份不绕过屏蔽。认领人展示额外检查当前成员和屏蔽，不泄露邮箱。
- 归档圈子只读，包括禁止留念转换。写事务采用 READ_COMMITTED，统一按圈子 → 清单 → 事项顺序锁定并重新鉴权；读取使用只读可重复读事务。
- 认领绑定 circle_member.id，退圈外键 SET NULL；重入圈得到新成员关系，不恢复原认领。所有修改携带 revision，旧版本返回 409 CHECKLIST_CHANGED，避免抢领或覆盖。
- 新清单、新事项带 UUID requestKey，同作者同父级唯一；同键同内容返回原结果，复用键更换内容返回 409。留念按事项原子去重，同内容重试返回原回忆，不重复发帖；不同内容返回 409。
- 本轮独立追加 H2 / MySQL V41，不修改既有迁移。开发 / 自动测试使用隔离副本、内存库和独立端口，不改变当前网站数据库或运行配置。

## 接口

统一前缀 `/api/circles/{circleId}/checklists`，需登录，写入需 CSRF。

| 方法 / 路径 | 输入 | 返回 |
| --- | --- | --- |
| GET 前缀 | category=all/WISH/PREPARATION，cursor | {items,nextCursor} |
| POST 前缀 | title,description,category,requestKey | ChecklistView |
| GET /{listId} | filter=all/open/done，cursor | {list,items,nextCursor} |
| PATCH /{listId} | title,description,category,revision | ChecklistView |
| DELETE /{listId} | revision | 204 |
| POST /{listId}/items | title,note,dueOn?,requestKey | ItemView |
| PATCH /{listId}/items/{id} | title,note,dueOn?,revision | ItemView |
| DELETE /{listId}/items/{id} | revision | 204 |
| PUT /{listId}/items/{id}/claim | claimed,revision | ItemView |
| PUT /{listId}/items/{id}/completion | completed,revision | ItemView |
| POST /{listId}/items/{id}/memory | revision,title,body,occurredOn,location,mediaIds,mediaCaptions | {item,postId} |

ChecklistView：id,circleId,creator,title,description,category,revision,totalCount,completedCount,canManage,canWrite。

ItemView：id,listId,creator,title,note,dueOn,status,assignee?,assignedToMe,completedAt?,revision,memoryPostId?,claimed,canEdit,canClaim,canRelease,canComplete,canReopen,canWriteMemory。

## 验证计划

H2 / MySQL：创建幂等、版本竞争、路径隔离、圈外 / 退圈 / 归档 / 屏蔽、成员关系级联、日期边界、分页与统计、回忆照片事务及重复提交；浏览器：创建心愿和准备清单、添加 / 编辑事项、认领释放、完成恢复、附照留念、手机排版。全量前端单元 / 类型 / 构建和后端 verify。

## 2026-11-26 验证结果与集成限制

- 前端全量单元测试 49 个文件、296 项通过，其中清单组件 13 项；`vue-tsc --noEmit` 和独立输出目录的 Vite 生产构建通过。
- 当前后端源码的隔离副本 `mvnw.cmd -B verify` 通过：共发现 760 项，实际执行 388 项通过，372 项按运行条件跳过，0 失败、0 错误；清单 H2 集成测试 14 项通过。
- 全新临时 MySQL 8.4 从空库执行迁移后，清单集成测试 14 项、并发测试 6 项全部通过，0 跳过。覆盖同键并发创建清单和事项、双人抢领及编辑冲突、并发留念去重、无效照片整笔回滚、等待圈子锁后重新检查归档和退圈，以及删除回忆后的外键与防重发。
- Chromium 使用此次 `verify` 新打包的后端重跑 4 条流程，全部通过：心愿附照留念、准备清单与截止日期、双账号抢领和重复发布、320 / 390px 布局及基础无障碍。
- 后端隔离副本与主工作区统一使用唯一的账本索引迁移 `V45__gathering_ledger_query_indexes.sql`；两种数据库目录均作同样处理，SQL 内容及其他后端源码保持一致。以上后端结果不代表未经处理的主工作区已经通过集成启动。
- **主工作区迁移编号已统一（2026-11-26）**：足迹使用 `V44__circle_footprints.sql`，账本索引使用 `V45__gathering_ledger_query_indexes.sql`，不再存在重复版本 44。只读检查确认本机主库历史停在 `V34`，未执行过这两项新迁移，因此没有对已应用迁移执行 `repair`、清库或改写历史。
- `scripts/test-mysql.ps1` 已纳入两类清单 MySQL 测试；浏览器脚本支持 `CHECKLISTS_E2E_BACKEND_DIR`，默认使用 `backend`，不再固定依赖旧日期快照。隔离运行示例：在 `frontend` 目录设置 `$env:CHECKLISTS_E2E_BACKEND_DIR='backend/target/checklists-h2-final'`，再运行 `node node_modules/@playwright/test/cli.js test --config playwright.checklists.config.ts`。
- 最终日志保存在本地忽略目录 `runtime/checklists-validation-20261126/`：`backend-verify-current.log`、`mysql-fresh-current.log`、`browser-current.log`、`frontend-unit-current.log`、`frontend-typecheck-current.log`、`frontend-build-current.log`。前端构建使用独立输出目录；未更新线上静态资源，未重启网站或执行远程发布。本轮创建的两个临时 MySQL 容器及临时凭据已清理，验证日志和构建副本保留。
