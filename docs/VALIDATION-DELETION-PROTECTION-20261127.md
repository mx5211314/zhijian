# 删除保护补全验收 · 2026-11-27

## 结论

本轮删除保护补全已完成，独立快照的 H2 24 项、MySQL 24 项、前端 584 项及生产候选产物浏览器 4 条流程通过。后端全量套件未通过，不能据此宣布当前工作区全量通过或具备发布条件。

本轮只在本机独立端口、H2 内存库、临时 MySQL 容器和隔离附件目录验收，没有发布远程服务、替换运行中的网站产物或迁移、清理主库。

## 功能及文件

设计和接口已先写入 `docs/RECORD-PROTECTION.md` 的“2026-11-27 删除保护补全设计”。本次补全包括：

- 回收站显示预计永久删除时间和剩余可恢复时间；UTC 返回值按正确时区显示，翻页不重置旧条目的倒计时。
- 本人删除的本人内容可以再次确认后提前永久删除；取消不发送请求，失败保留条目和行内原因，允许重试。主记录的风险提示包括共同补充、评论和修改历史，独立补充使用单独提示。
- 新增 `POST /api/record-protection/trash/{type}/{id}/purge`，要求 `{ deletionId, confirm: true }`。校验身份、CSRF、作者、当前成员权限、删除来源和审核状态；删除编号绑定本次删除，旧页面不能删除恢复后再次删除的内容。
- 永久删除沿用圈子、主记录、补充、删除记录的锁顺序；数据库物理删除和图片重试任务同事务提交，文件在提交后且没有其他存储键引用时清理。
- 图片删除失败保留持久重试任务；单条到期内容被其他模块引用时保留本条并继续处理其他到期条目。编辑照片等提交后清理也检查共享存储键，避免误删仍被其他媒体元数据引用的文件。

| 文件 | 本轮相关改动 |
| --- | --- |
| `backend/src/main/java/cn/between/content/RecordProtectionController.java` | 永久删除路由及确认参数校验 |
| `backend/src/main/java/cn/between/content/RecordTrashService.java` | 永久删除权限、旧删除编号拦截、外键冲突提示和提交后清理 |
| `backend/src/main/java/cn/between/content/RecordCleanupService.java` | 复用物理清理、逐条容错、独立事务和图片持久重试 |
| `backend/src/main/java/cn/between/media/MediaService.java` | 提交后删除照片前核对共享存储键引用 |
| `backend/src/test/java/cn/between/RecordProtectionIntegrationTest.java` | 确认、权限、旧编号、退圈、归档及补充隔离回归 |
| `backend/src/test/java/cn/between/RecordCleanupIntegrationTest.java` | 事务提交、共享文件、存储失败重试、外键冲突及照片编辑回归；测试收尾先删记录再删圈子，兼容 MySQL 外键 |
| `backend/src/test/java/cn/between/MySqlRecordCleanupTest.java` | 在独立 MySQL 执行相同清理用例 |
| `frontend/src/views/RecordTrashView.vue` | 预计清理时间、危险确认、行内失败重试及重复操作保护 |
| `frontend/src/views/RecordTrashView.test.ts` | 取消不发送、确认编号、失败重试、卸载及分页倒计时等 7 项测试 |
| `frontend/src/lib/record-protection.ts`、`frontend/src/lib/record-protection.test.ts` | 永久删除请求、时间处理及文字版本展示回归 |
| `frontend/tests/deletion-protection.spec.ts` | 桌面和手机永久删除浏览器验收 |
| `frontend/tests/record-protection.spec.ts` | 按现有发布前、保存前检查更新交互脚本，保留编辑、历史恢复和回收站恢复断言 |
| `frontend/playwright.deletion-protection.config.ts`、`scripts/run-deletion-protection-e2e.mjs` | 独立端口和测试库的浏览器验收入口 |

## 验证结果

| 范围 | 实际结果 | 说明 |
| --- | --- | --- |
| H2 删除保护及清理专项 | 24 / 24 通过，0 跳过 | 记录保护 16 项、清理 8 项 |
| 独立 MySQL 专项 | 24 / 24 通过，0 跳过 | 记录保护 16 项、清理 8 项；独立 MySQL 8.4 容器 |
| 修正测试收尾后的复测 | 32 / 32 通过，0 跳过 | 上述 MySQL 24 项加 H2 清理 8 项；与前两行重叠，不额外计为 32 项独立覆盖 |
| 前端全量单测 | 91 个文件、584 / 584 通过 | 采用 `frontend-suite-final.log`；较早一轮 3 项失败的记录保留，已由本轮复测替代 |
| 前端生产构建及产物校验 | 通过 | `--stage-only` 生成候选产物，没有替换运行网站 |
| 浏览器候选产物验收 | 4 / 4 通过，进程退出码 0 | 未配置重试；保留 90 秒用例时限及全部断言，最终 37.8 秒完成 |
| 浏览器后端 JAR 打包 | 通过 | 使用跳过测试的打包，不代替测试结果 |
| 后端全量套件 | 未通过 | 共 1245 项：618 通过、9 失败、20 错误、598 跳过；跳过项不算通过 |

浏览器最终覆盖：

1. 桌面普通删除进入回收站、显示预计永久删除时间、恢复，再次删除后取消永久删除不发请求；确认后提交本次删除编号，永久删除后恢复返回 404。
2. 375px 手机永久删除失败显示行内原因并可重试；永久删除共同补充后保留所属记录及其他回收站条目，页面无横向溢出。
3. 桌面创建、编辑、修改前后对比、恢复本人旧版本、软删除及回收站恢复，保留原文字内容校验。
4. 375px 手机历史对比上下排列、回收站加载失败重试及横向溢出检查。

这属于桌面浏览器及模拟手机视口验收，不代表真实 iOS / Android 设备验收。图片清理使用模拟存储验证调用顺序、引用保护和持久重试，没有删除真实生产附件。

## 失败排查及复测过程

- MySQL 初轮清理用例在测试收尾时报外键错误：原测试假定删除圈子会级联删除记录。修正为先物理删除本用例记录再移除圈子，重新执行 MySQL 24 项和 H2 清理 8 项全部通过。没有修改产品外键规则。
- 桌面旧脚本漏掉新增的发布前、保存前检查；补齐确认交互后，保留原有历史对比及恢复断言。
- 一次单独重跑与上一轮验收服务退出重叠，不能作为有效功能结论。随后完整启动独立服务重新验证。
- Vite 开发服务首轮冷编译消耗了桌面永久删除用例的大部分时限，导致一轮 3 通过、1 超时。检查 trace 后改为加载本轮已通过生产构建的候选产物；未放宽时限、断言或增加重试，最终四条全部通过。

## 后端全量未通过项

以下是本次快照的实际结果，不将其推定为当前共享工作区仍存在或已经修复：

| 测试类 | 失败 / 错误 | 现象 |
| --- | --- | --- |
| `ApiIntegrationTest` | 1 / 0 | 邀请、移除权限用例预期 403，实际 400 |
| `CircleManagementIntegrationTest` | 1 / 0 | 圈子管理用例预期 200，实际 400 |
| `CircleOrganizationIntegrationTest` | 1 / 0 | 归档影响中的有效邀请数量预期 1，实际 0 |
| `CommunitySafetyIntegrationTest` | 1 / 0 | 双向屏蔽相关用例预期 200，实际 400 |
| `GatheringsAnniversariesIntegrationTest` | 1 / 0 | 活动时间、地点变更通知断言失败 |
| `MemoryVoiceMemoMigrationTest` | 1 / 0 | H2 语音迁移历史断言失败 |
| `NotificationCategoriesIntegrationTest` | 1 / 0 | 安全事件分类数量预期 1，实际 2 |
| `NotificationGroupingIntegrationTest` | 0 / 12 | 测试账号初始化触发数据完整性错误 |
| `NotificationNavigationIntegrationTest` | 0 / 7 | 测试账号初始化触发数据完整性错误 |
| `NotificationUnreadIntegrationTest` | 1 / 1 | 公告修订未读断言失败；`join_request_read` 插入主键冲突 |
| `RecordSortingIntegrationTest` | 1 / 0 | 发生日期模式的分页结果断言失败 |

本轮删除专项未出现失败，但全量结果仍未满足项目“后端测试必须通过”的发布要求。其他任务在共享目录持续修改代码，本次没有覆盖或代为修改这些模块。

## 快照与证据边界

- 本轮验收根目录：`runtime/deletion-protection-validation-20261127-102231/`。原始日志、报告和截图只保存在被 Git 忽略的本地 `runtime/`，不纳入提交。
- `backend-targeted.log`：H2 24 项通过；`mysql-targeted-final.log`：MySQL 24 项加 H2 清理 8 项通过，临时 MySQL 容器已经清理。
- `frontend-suite-final.log`：584 项通过；`frontend-build.log`：前端构建和候选产物校验通过；`browser-package.log`：浏览器后端打包成功。
- `browser-built.log` 和 `runtime/deletion-protection-e2e/results-built/.last-run.json`：最终浏览器 4 项通过，失败列表为空，验收服务已关闭。
- `backend-full.log` 与 `backend/target/surefire-reports/`：全量 1245 项的原始失败、错误和跳过记录。
- 初始快照存在重复 V68 迁移编号；仅在验收副本将 `V68__personal_recent_search.sql` 改为 `V68_1__personal_recent_search.sql`，映射记录在 `validation-migration-map.json`。这不是对主库迁移历史执行 repair，也不证明当前工作区迁移可直接上线。
- 收尾逐文件核对时，删除服务、控制器、清理服务、相关测试、回收站页面及浏览器脚本均与本轮验收副本一致。共享工作区的 `MediaService.java` 另有图片编码、上传回滚和封面读取权限改动；本轮相关的 `deleteFilesAfterCommit` 引用检查仍一致，但整文件以及其他任务的后续改动不能用本报告代替重新验收。

最终浏览器使用 `18159 / 5259` 独立端口和本轮生产候选目录；测试结束后服务已关闭。没有改动运行网站的产物指向。

## 2026-11-27 13:06 重启后的实际运行服务验收

用户重启服务后，直接验证当前运行的 MySQL API `18082` 和正式前端入口 `3000`，没有启动另一套验收后端。后端 PID 为 `65844`，启动时间为 `2026-11-27 13:02:00 +08:00`，使用 `mysql` profile；启动日志显示 Flyway 校验 52 个迁移、执行 4 个新增迁移后到 `V79`，应用正常启动。测试前后后端与 Vite PID 保持不变。本轮没有执行迁移或重启服务。

浏览器使用 Chrome 的临时隔离上下文，相当于无痕模式，不复用用户普通窗口的登录状态。使用独立新测试账号运行原有四条桌面、375px 手机用例；将原先演示自动登录改为测试账号登录，功能断言和 90 秒时限保持不变。

| 实际运行服务验证 | 结果 |
| --- | --- |
| `18082` API `/api/health/ready` | HTTP 200，`UP` |
| `3000` 正式前端 `/api/health/ready` | HTTP 200，`UP` |
| `5173` 开发预览 `/api/health/ready` | HTTP 200，`UP` |
| 既有域名 `xin521.zh.kg` 的 HTTP `/api/health/ready` | HTTP 200，`UP` |
| 桌面普通删除、预计永久删除时间、恢复、取消和确认永久删除 | 通过；永久删除后恢复返回 404 |
| 手机补充永久删除失败、行内原因、重试、所属记录保留 | 通过；首次错误由浏览器拦截模拟，重试请求到达实际 API |
| 桌面发布、编辑、文字历史对比、恢复旧版本、回收站恢复 | 通过 |
| 手机历史上下排列、加载失败重试、无横向溢出 | 通过；读取失败由浏览器拦截模拟 |

最终为 **4 / 4 通过，0 失败、0 跳过、0 重试，23.6 秒，进程退出码 0**。测试时段为 `2026-11-27 13:06:12—13:06:35 +08:00`。查看了手机危险确认和桌面历史对比两张截图，说明与操作按钮完整。

测试脚本的收尾监听未捕获 API 创建响应，因此不能采用日志中空列表作为已清理证据。随后核对唯一测试账号 `19`、创建时间、记录 ID、附件数量、圈子成员和邀请数量，在事务内仅清理本轮剩余记录 `23—26`；记录 `22` 已由永久删除用例清除。复核剩余记录数为 `0`，测试圈子 `16` 已归档；保留独立测试账号及归档空圈子。没有操作其他账号记录、已有圈子或真实附件。临时脚本已补正注册响应取值和创建响应跟踪。

原始证据保存在被 Git 忽略的 `runtime/deletion-restart-20261127-1305.log`、`runtime/deletion-restart-20261127-1305/results.json`、`.last-run.json` 和截图目录。本次实际服务验收覆盖本模块功能，不替代前述后端全量套件，未将既有 9 失败、20 错误视为已修复。
