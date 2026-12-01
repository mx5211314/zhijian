# 站长运维面板

## 范围与隔离

入口为「站点管理 → 站长运维」，路由 `/admin/operations`。全部管理接口逐次校验 `AdminPolicy`，圈主不自动获得权限。存储仅返回聚合数字，故障不保存正文、邮箱、验证码、密码、查询参数或原始异常。已有圈子、文件和内容读取权限保持原规则。

备份和恢复作业在应用内单队列执行，执行状态持久化；进程中断会将未完成作业标记失败。只写 `BETWEEN_OPERATIONS_DIRECTORY` 指定的私有目录（默认 `./data/operations`），不接受客户端文件路径，不提供数据库或附件下载接口。不会调用部署、修改生产数据库或发送邮件。

## 接口

| 方法 | 路径                                             | 作用                                                              |
| ---- | ------------------------------------------------ | ----------------------------------------------------------------- |
| GET  | `/api/operations/status`                         | 公开的维护状态，仅含开关、提示和模式                              |
| GET  | `/api/admin/operations`                          | 存储、维护配置、备份、演练和近 7 天故障汇总                       |
| PUT  | `/api/admin/operations/maintenance`              | `{enabled,mode,message,retentionDays,revision}`，乐观锁更新       |
| POST | `/api/admin/operations/backups`                  | `{confirmed:true}`，进入数据库与全部私有文件备份队列              |
| POST | `/api/admin/operations/backups/{id}/verify`      | 重新检查完整清单、文件大小和 SHA-256                              |
| POST | `/api/admin/operations/backups/{id}/drills`      | `{confirmed:true}`，恢复到独立 H2 与独立文件目录并校验            |
| GET  | `/api/admin/operations/audits?cursor=&action=`   | 按 ID 游标分页查询既有配置、公告和管理操作                        |
| GET  | `/api/admin/operations/faults?cursor=&category=` | 仅 API / UPLOAD / MAIL 分类、固定错误码、接口模板、请求编号和时间 |

写接口沿用 Session 与 CSRF；无权限返回 403，缺失作业返回 404，冲突或已有作业运行返回 409。创建作业返回 202 与作业编号，页面轮询读取实际结果。

## 维护与数据一致性

- `READ_ONLY`：保留浏览，暂停业务写入。
- `PAUSE_UPLOADS`：仅暂停图片和文件上传。
- `UNAVAILABLE`：暂停普通业务读取和写入。
- 站长后台、健康检查、维护状态和登录/退出入口保留；管理员依然受各业务原有鉴权约束。普通用户无法利用 URL 参数绕过。
- 备份必须先启用 `READ_ONLY` 或 `UNAVAILABLE`，并等待进行中的业务写请求完成；备份期间管理员业务写入也暂停，后台查询和退出维护保持可用。作业执行中禁止关闭维护或切到仅暂停上传。
- 使用 JDBC 一致性事务逐表导出，包含当前迁移版本和每张表的列定义；图片与附件包含历史版本和未引用文件。导出后核对数据库引用的全部文件，存在缺失即失败。
- 压缩包清单记录各条目的字节数与 SHA-256；校验必须完整读取所有条目，禁止重复、越界和额外条目。
- 恢复只使用服务端生成的新 UUID 目录和随机密码 H2 文件库，通过当前 Flyway 建立结构，导入全部业务表，恢复文件，并核对逐表数据摘要、数量、外键和文件摘要。演练不启动网站、不发送邮件、不连接源库写数据。它验证跨数据库的数据与文件可恢复性，不等同于 MySQL 生产切换演练。
- 默认保留 30 天，可设 1–365 天；到期清理只针对本模块创建的备份压缩包及隔离演练目录，保留作业记录。

## 故障与追踪

启用后统计接口 5xx、图片/附件上传失败，以及验证码和订阅摘要投递失败。已发生的旧日志不回填，不将被维护策略主动拒绝的请求计为接口故障。列表与汇总由数据库保存，重启不清零；原始异常仍由现有日志机制排查。故障保留 30 天。操作追踪复用 `admin_audit`，包含公告、邮件开关、反馈回复与状态、维护配置、备份、校验和恢复演练；仅显示管理员编号、动作与目标编号。

## 配置

Spring 前缀为 `between.operations`：`directory`（默认 `./data/operations`），`storage-quota-bytes`（默认 0，表示未设站点配额；剩余容量显示所在磁盘可用空间）。也支持环境变量 `BETWEEN_OPERATIONS_DIRECTORY`、`BETWEEN_OPERATIONS_STORAGE_QUOTA_BYTES`。目录不得位于私有媒体目录内，也不得包含私有媒体目录。所有时间通过 ISO UTC 输出，页面按本地时区展示。

## 2026-11-26 验收与交付

主要实现位于 `backend/src/main/java/cn/between/operations/` 和 `frontend/src/views/AdminOperationsView.vue`；前端接口封装为 `frontend/src/lib/site-operations.ts`，公共维护提示为 `frontend/src/components/SiteMaintenanceNotice.vue`。H2 / MySQL 分别使用对应目录下的 `V60__site_operations.sql`。后台入口、路由、安全配置、邮件故障记录与后台定时任务只做必要接入；备份期间借用提醒也参与写入锁。

工作区存在并行开发，后端在独立源码快照中执行，测试目录与业务数据库分离。最终记录位于 `runtime/operations-validation-20261126/final-result.json`，日志、截图、数据库和临时产物均处于 Git 忽略目录。

| 验证 | 实际结果 | 证据（相对工作区） |
| --- | --- | --- |
| 当前后端快照全量 `verify` | 共 986 项，实际执行 497 项，失败 0，错误 0；489 项条件测试跳过；打包成功 | `runtime/operations-validation-20261126/backend-current-full.log` |
| 当前快照运维与反馈回归 | 17 项通过，其中运维 11 项 | `runtime/operations-validation-20261126/backend-current-final.log` |
| 独立 MySQL 运维验收 | 11/11 通过；由 MySQL 导出并恢复到独立 H2，核对逐表摘要、外键和文件；临时容器及凭据已清理 | `runtime/operations-validation-20261126/mysql-current-final.log` |
| 前端单元测试 | 59 个文件、356 项通过 | `runtime/operations-validation-20261126/frontend-tests-final.log` |
| Vite 产物构建 | 通过，仅输出至隔离验收目录 | `runtime/operations-validation-20261126/frontend-build-final.log` |
| Chromium 浏览器验收 | 4/4 通过，覆盖入口、维护、备份、校验、真实隔离恢复、权限、失败重试和撤权清理 | `runtime/operations-validation-20261126/browser-final.log` |
| 布局与无障碍 | 320 / 390 / 768 / 1280px 无横向溢出；运维区域 WCAG 2 A / AA 检查无违规；已目视检查手机页面 | `frontend/tests/site-operations.spec.ts` 与浏览器验收日志 |
| 全项目 TypeScript 检查 | 未通过：并行开发的 `MoodJournalView.vue` 仍有 6 处错误，涉及未使用项、圈内心情返回值及联合类型字段 | `runtime/operations-validation-20261126/frontend-typecheck-latest.log` |

新增边界验收覆盖：备份等待已有业务写入结束、冻结后阻止新增写入、数据库引用文件缺失时备份失败且清除半成品、上传和接口故障记录脱敏，以及审计目标编号持久化。损坏归档禁止恢复，过期清理不删除业务媒体。

前端全项目类型检查门禁仍未通过，因此不能将 Vite 构建成功写成完整的 `npm run build` 通过，也未替换正在使用的网站文件、重启其服务或执行远程部署。恢复能力仍以本文的隔离 H2 演练范围为准；未执行向现有 MySQL 数据库覆盖恢复或生产切换。
