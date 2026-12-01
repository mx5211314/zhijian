# 搜索体验验收记录

验证日期：2026-11-27，时区 Asia/Shanghai。设计与接口见 `docs/SEARCH-EXPERIENCE.md`。

## 本次完成

- 搜索输入停顿 350ms 自动执行；回车、搜索按钮和最近词立即执行；中文输入法组词期间不请求，清空和卸载取消等待中的请求。顶部入口与列表搜索复用同一实现。
- 搜索范围明确展示圈子、本人收藏、日常 / 共同回忆及照片限制；组合条件取交集，切换条件重置分页并拒绝旧响应。
- 标题和正文纯文本高亮，英文匹配忽略大小写，特殊字符按字面匹配；长正文摘要移至首个命中附近。
- 服务端保存本人最近 10 个搜索词，去重置顶，支持逐条删除、全部清空；刷新保留，退出及切换账号立即清理客户端状态，旧响应不能恢复前一账号的词。
- 最近搜索接口仅从会话获取本人 ID，沿用认证和 CSRF；同一账号写操作加行锁，防止并发产生重复词或突破数量上限。
- H2、MySQL 各新增 `V74__personal_recent_search.sql`。真实 MySQL 验证额外发现分页游标受 JDBC 时间转换影响；`PostOrdering.java` 改为读取数据库文本排序键，修复重复页及缺失日期记录漏页。相关设计同步至 `docs/RECORD-SORTING.md`。

## 主要文件

| 范围 | 文件 | 改动 |
| --- | --- | --- |
| 输入与范围 | `frontend/src/composables/use-search-input.ts`、`frontend/src/components/ContentSearchFilters.vue`、`frontend/src/App.vue`、`frontend/src/views/FeedView.vue` | 防抖、组词、范围和请求竞态 |
| 高亮与摘要 | `frontend/src/lib/content-organization.ts`、`frontend/src/components/PostCard.vue` | 安全高亮和长正文命中摘要 |
| 个人历史 | `frontend/src/stores/recent-search.ts`、`frontend/src/lib/recent-search.ts` | 个人历史状态、顺序写入和账号隔离 |
| 后端 | `backend/src/main/java/cn/between/content/RecentSearchController.java`、`RecentSearchService.java`、`backend/src/main/java/cn/between/persistence/RecentSearchMapper.java` | 本人接口、输入验证和并发控制 |
| 迁移 | `backend/src/main/resources/db/migration/V74__personal_recent_search.sql`、`backend/src/main/resources/db/mysql/V74__personal_recent_search.sql` | 最近搜索表及索引 |
| 分页兼容 | `backend/src/main/java/cn/between/content/PostOrdering.java` | 数据库时间文本投影与缺失日期边界 |
| 浏览器回归 | `frontend/tests/search-experience.spec.ts`、`frontend/playwright.search-experience.config.ts`、`scripts/run-search-experience-e2e.mjs` | 桌面、375px 手机布局及账号隔离 |
| MySQL 回归 | `scripts/test-search-experience-mysql.mjs` | 独立临时容器、固定源码快照与结束清理 |

## 已取得的验证结果

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 前端全量单元测试 | 91 个文件、585 项全部通过 | `runtime/search-validation-20261127/frontend-unit-limited.log` |
| 前端类型检查及生产候选构建 | 通过；候选构建未替换网站 | `runtime/search-validation-20261127/typecheck-recheck.log`、`frontend-build.log` |
| H2 搜索、历史并发、内容筛选及排序专项 | 4 个测试类、25 项通过，0 跳过；后端 package 通过 | `runtime/search-validation-20261127/backend-verified/target/surefire-reports/`、`backend-focused-verified.log` |
| Chromium 浏览器流程 | 3 项通过 | `runtime/search-validation-20261127/browser-recheck.log` |
| 真实 MySQL 搜索、历史并发、筛选及排序 | MySQL 8.4，4 个测试类、25 项全部通过，0 跳过；退出码 0，临时容器和凭据已清理 | `runtime/search-validation-20261127/mysql-pinned.log`、`runtime/search-validation-20261127/mysql-backend-1795749109612/target/surefire-reports/` |

浏览器检查覆盖连续输入仅产生一次搜索请求、中文组词、安全高亮、圈子与作者组合筛选、共同回忆和照片开关、最近词刷新 / 点击 / 删除 / 清空、两个账号隔离、收藏范围、375px 页面无横向溢出，以及桌面顶部入口跳转自动搜索。手机检查使用页面内搜索，顶部搜索框按现有移动布局隐藏。

前端首轮全量执行受到大量并行构建影响，启动时序测试出现 5 秒超时；同文件独立执行 3 项通过，将全量 worker 限制为 2 后 585 项全部通过。未为此修改启动逻辑或放宽断言。

## 整库集成状态与验证边界

- 首轮后端全量快照共运行 1245 项：619 通过、9 失败、19 错误、598 跳过，不能认定整库通过。失败明细保留于 `runtime/search-validation-20261127/backend-final/target/surefire-reports/`，日志为 `backend-all.log`。
- 失败涉及圈子成员审计接口变更后的旧调用、邀请 / 通知断言、通知测试用户名超过 32 字符、迁移测试固定期望最新版本 67，以及排序缺失日期跨页。排序问题已在本次专项修复，其余由各并行模块继续集成，旧快照结果不代表当前代码仍有全部相同问题。
- 后续直接从持续更新的工作区复制源码时，又遇到新加入的 `ListPaginationIntegrationTest`、`MediaAccessProtectionIntegrationTest` 调用 `removeMember` 缺少原因参数而编译失败。日志分别为 `mysql-final.log`、`mysql-complete.log`。没有删除或屏蔽这些测试；最终专项改用固定快照验证。
- 固定后端源码为 `runtime/search-validation-20261127/backend-verified/`。搜索控制器、服务、Mapper、两份 V74、`PostService.java`、`PostOrdering.java` 及搜索权限测试与工作区逐项比较 SHA-256 一致。其他模块仍可能继续变化，专项成功不替代整库集成。
- 收尾核对时，工作区 `RecordSortingIntegrationTest.java` 比已验证快照多了两条分页诊断输出，原断言和测试逻辑一致；保留并行任务的输出改动，没有以测试文件哈希不一致推断功能变化。
- MySQL 排序测试中原 `2099-01-01` 超出现有 `TIMESTAMP` 列支持范围，已将测试用编辑日期改为 `2030-01-01`，保持“编辑时间不影响互动排序”的断言；没有修改数据库列类型。
- 浏览器验收使用 `backend-final` 的 H2 候选包；后续分页修复另在 `backend-verified` 通过 H2 专项，并由真实 MySQL 专项复核。
- 本次未升级开发或生产主库、未替换正在运行的网站、未部署远程服务。测试使用独立 H2 与临时 MySQL 容器，不调用真实邮件服务。

## 2026-11-27 重启后实际服务复核

用户重启服务后，于当日 13:15—13:27（Asia/Shanghai）直接复核当前运行服务。浏览器使用 Chrome 独立无痕 BrowserContext（headless，不加载用户配置或已有登录），访问 3000 端口实际发布构建；未启动替代后端或候选站点。

- 后端 18082、开发前端 5173、发布入口 3000、既有域名入口的 `/api/health/ready` 均返回 200 / UP；配置均为 `demo: false`。域名与本地 3000 的首页 SHA-256 均与 `frontend/dist/index.html` 相同。
- 当前后端 PID 为 65844，启动日志时间为 13:02:01，参数为 `--spring.profiles.active=mysql --server.port=18082`。日志确认重启时从 V67 执行 V73、V74、V78、V79，并于 13:02:11 到达 V79；另直接读取 Flyway 历史确认 V74、V79 的 `success=true`。这些迁移由本次用户重启触发，不是此前隔离验收操作。
- 运行 JAR 与 `backend/target/zhijian-api.jar` 的 SHA-256 相同：`BE59F43B63823B73B4D9BCEFE96118E3843822286B3F908F4864D70A63044049`。
- 实际构建与 MySQL 完成 24 组检查：350ms 防抖、中文组词、安全大小写高亮与长正文命中摘要、圈子 / 作者 / 共同回忆 / 照片组合筛选、最近搜索刷新 / 置顶 / 单删 / 清空、账号切换隔离、最多 10 条及并发同词去重、伪造 userId 无效、匿名拒绝、CSRF 和非成员权限，以及桌面顶部入口。浏览器无未处理脚本异常或 HTTP 5xx。
- 六种排序均跨 3 页完成：`newest`、`oldest`、`occurred`、`recentInteraction`、`photosFirst` 各 29 条，`participated` 28 条；逐一比较主键集合，无重复、遗漏或无限分页，包含缺失发生日期的记录。
- 补充 2 组手机检查：375px、触屏上下文下，收藏和共同回忆页面均等待目标记录出现且列表 `aria-busy=false` 后验收；两页文档宽度均为 375px，无横向溢出。初次手机截图曾在加载占位阶段，补查结果见 `mobile-results.json`，不以占位截图认定结果加载成功。
- 首次尝试注册遇到并行验收累积的注册限流 429；未调整或重置限流。改为通过本地应用数据库账号准备 2 个随机密码专用账号，再走真实登录接口完成验证，本轮不声称注册流程通过。
- 30 条主验证记录及 1 条手机补查记录均经业务接口删除并从回收站清除；验证圈子先归档，再仅按本轮主键和账号归属核验清理。最终删除 2 个专用账号、1 个专用圈子，剩余本轮业务记录为 0，临时凭据文件已删除；未上传附件、未邀请朋友。

证据位于 `runtime/search-restart-20261127/`：`results.json`（24 组）、`mobile-results.json`（2 组）、`cleanup.json`、`verify.log`、`mobile-verify.log`，以及桌面和手机截图。只补充验收资料，本轮未修改业务代码、部署、重启服务或重新运行后端全量测试；先前整库全量结果仍按其快照边界保留。

## 复跑命令

```powershell
cd frontend
node node_modules/vitest/vitest.mjs run --maxWorkers=2
node ../scripts/build-frontend.mjs --stage-only
$env:BETWEEN_SEARCH_JAR = 'runtime/search-validation-20261127/backend-verified/target/zhijian-api.jar'
node node_modules/@playwright/test/cli.js test --config playwright.search-experience.config.ts
cd ..
$env:BETWEEN_SEARCH_BACKEND_SOURCE = 'runtime/search-validation-20261127/backend-verified'
node scripts/test-search-experience-mysql.mjs
```

不指定 `BETWEEN_SEARCH_BACKEND_SOURCE` 时，MySQL 脚本会复制当时的 `backend/`；结果仅适用于该轮源码快照。
