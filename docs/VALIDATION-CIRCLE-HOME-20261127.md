# 圈子首页信息层级验收（2026-11-27）

## 交付范围

默认圈子首页按「封面和简介 → 圈内公告 → 待处理申请／活动 → 最新记录 → 相册和成员入口」排列，桌面与手机顺序相同。沿用圈子的自定义主题、管理菜单、记录排序与工具页，不新增后端业务接口。设计与复用接口见 `docs/design/圈子首页信息层级.md`。

- `frontend/src/views/CircleView.vue`：调整五层布局；公告独立展示；默认首页手动加载更多，兼容记录 ID 游标和排序游标；保留相册、成员和新人欢迎页入口。
- `frontend/src/components/CircleHomeAttention.vue`：仅在默认首页加载最多三项近期活动；按角色展示申请入口；分别呈现加载、失败重试和空态。切圈、刷新及卸载取消旧请求，迟到响应不覆盖当前页面；失去权限清空圈子并要求手动重新检查。
- `frontend/src/components/CircleHomeAttention.test.ts`：覆盖摘要截取、取消请求、迟到响应、重试及权限失效。
- `frontend/tests/circle-home-hierarchy.spec.ts`、`frontend/playwright.circle-home.config.ts`、`scripts/run-circle-home-e2e.mjs`：提供隔离浏览器验收，使用本机独立 demo 后端和内存库。

首页不预先加载成员完整名单或相册，也不把首批活动长度当作全部活动数量。公告编辑、待审申请及成员管理继续由原接口鉴权；普通成员不能看到管理申请入口。

## 验证环境与版本

存在并行开发，因此验证使用 `runtime/circle-home-final-20261127` 固定源码副本，避免运行中的测试读取一半新、一半旧的文件。前端采用生产构建产物和 Vite preview，端口为 `5187`；真实接口浏览器流程复用隔离 demo 后端 `18127`，数据仅存在于独立 H2 内存库。后端 JUnit 使用 test profile。

2026-11-27 11:24 的生产构建浏览器报告为 7 passed、0 skipped、0 unexpected、0 flaky，耗时约 3.3 分钟。最后额外同步的 `aria-busy` 属性已再次通过类型检查、生产构建（25.61 秒）、组件单元测试 5 项及错误重试浏览器用例。11:38 核对的八个首页与修正测试文件均与固定副本一致，源码校验记录保存在 `runtime/circle-home-final-20261127/verified-source-hashes.json`。最终结论以该副本及各项日志对应时间为准，不声称后续并行修改已被本次验证覆盖。

## 前端与浏览器结果

| 检查 | 已完成结果 |
| --- | --- |
| 首页相关单元测试 | 2 个文件、13 项通过 |
| 固定副本前端全量单元测试 | 93 个文件、602 项通过 |
| TypeScript／Vue 类型检查 | `vue-tsc --noEmit` 通过 |
| 生产构建 | `vite build --outDir dist` 通过；仅写固定副本的 dist |
| 生产构建浏览器验收 | 7 项通过 |
| 桌面与手机视觉检查 | 已检查 1440px、390px 截图；其余宽度由布局断言覆盖 |

浏览器覆盖：

1. 320／390／768／1440px 五区 DOM 与纵向顺序一致，无横向溢出，主要入口高度不少于 44px；近期活动最多三项。
2. MEMBER／ADMIN 的公告与活动空态、申请入口及公告编辑权限。
3. 活动摘要失败时记录仍可用，手动重试恢复；首页记录不会因滚动自动追加。
4. 归档圈子保留公告与入口，发布禁用；活动接口撤权后不残留圈子资料、不循环重试。
5. 非默认排序使用独立排序游标时，仍可手动继续翻页。
6. 真实接口完成公告保存、待审申请展示与跳转、活动详情直达、成员弹窗；相册及新人欢迎入口另由导航断言覆盖。

原 60 秒隔离后端等待上限不足，已提高到 180 秒；当前负载下曾测得启动约 88 秒。生产构建验收避免开发服务预编译影响首屏等待。

## 后端全量扫描与失败复核

全量首轮于 11:23 完成：1295 项，2 failures、18 errors、612 skipped。失败集中在以下旧测试，不能把这一轮记为全量通过：

- `CommunitySafetyIntegrationTest`：成员移除请求缺少并行成员审计功能要求的 `reason`。主工作区已有修复，已同步固定副本；18 项定向复测通过。
- `MemoryVoiceMemoMigrationTest`：用例验证 V66 → V67，但不指定目标版本导致继续升级到 V79。为该验证配置 `.target("67")`，保留 V66 checksum、历史行数、音频、配额和级联删除断言；H2 用例通过，MySQL 用例因未启用相应环境而跳过。
- `PermissionMatrixIntegrationTest`：主工作区已修正旧封面值及成员操作原因；继续复核发现列表通配路径断言问题，以及 SELF 测试数据没有清空 `circle_id`、违反 `ck_post_scope`。实际搜索响应已包含且仅包含合法对照记录，因此改用精确数量／ID 断言；同时按既有约束构造 SELF 数据。11:37 最终复测 20 项通过，0 failures、0 errors、0 skipped，命令返回 `BUILD SUCCESS`。

三个修正类最终报告共 40 项，其中 39 项通过、1 项 MySQL 条件测试跳过，0 failures、0 errors。这是分批定向复测汇总。

首轮中 `ActivityIntegrationTest` 19 项、`CircleManagementIntegrationTest` 7 项、`GatheringsAnniversariesIntegrationTest` 15 项、`JoinApprovalIntegrationTest` 11 项均通过，先前活动通知相关失败未在该固定副本复现。

后端结果按「全量扫描 + 修正类定向复测」记录，不能把分批结果说成同一次全量命令全部通过。612 项跳过主要是未开启的 MySQL 条件测试；跳过不算通过，本轮没有实际 MySQL 验收结论。

## 复现与证据

在选定的固定副本 frontend 下运行：

```powershell
node node_modules/vitest/vitest.mjs run
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit
node node_modules/vite/bin/vite.js build --outDir dist
$env:BETWEEN_API_URL='http://127.0.0.1:18127'
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5187 --strictPort
```

在已启动隔离前后端时，从工作区 frontend 下运行浏览器验收：

```powershell
$env:BETWEEN_CIRCLE_HOME_REUSE_BACKEND='true'
$env:BETWEEN_CIRCLE_HOME_REUSE_FRONTEND='true'
node node_modules/@playwright/test/cli.js test --config playwright.circle-home.config.ts
```

全量后端命令为 `./mvnw.cmd -B test`；三个失败类的复核命令为 `./mvnw.cmd -B '-Dtest=CommunitySafetyIntegrationTest,MemoryVoiceMemoMigrationTest,PermissionMatrixIntegrationTest' test`。使用 Java 21，执行前清除继承的数据库、邮件和应用环境变量，仅连接测试配置中的内存库。

证据仅保留在本地 runtime：`frontend-all-tests.log`、`frontend-typecheck.log`、`frontend-build.log`、`frontend-home-final.log`、`browser-production.log`、`browser-final-aria.log`、`backend-all-tests.log`、`backend-corrected-tests.log`、`backend-permission-final.log`，以及 `runtime/circle-home-hierarchy-validation-20261127/browser-report.json`。这些运行日志和测试产物不提交。

## 交付边界

本次没有发布远程服务，没有替换主工作区正在运行的网站产物，没有修改生产配置、迁移主数据库或向朋友发送邀请。浏览器中测试用户的邀请与申请仅发生在本机隔离内存库。当前结论是固定副本的本地验收，不代表生产部署或真实设备全浏览器验收。
