# 圈子互动本地验收记录

日期：2026-11-26，时区 Asia/Shanghai。

## 交付范围

本轮完成 @圈友、评论回复与讨论折叠、圈内投票、重要记录置顶，先完成圈子互动固定副本验收，再补充包含所有当时已写入模块的整仓固定副本回归。设计与接口见 `docs/CIRCLE-INTERACTIONS.md`。

- 草稿保存、重新打开、恢复 @圈友选择、发布；草稿阶段不发送提及通知。
- 编辑补选提及时复用同一接收人、同一动作的原通知，保留回复优先级、已读状态和提醒时间。
- 回复保留直接对象与讨论根节点，通知展开讨论并定位对应评论或补充；根评论删除后保留其他回复。
- 投票覆盖结果保密、多选、改票、旧版本冲突、禁止改票、截止时间和成员权限。
- 置顶覆盖管理员排序与取消，普通成员没有管理操作，隐藏或无权读取的记录不返回。
- 手机 320、390、430px 验证回复操作；修正回复对象文字对比度，通过相关 WCAG 检查。

## 本轮收尾改动

| 文件 | 改动及目的 |
| --- | --- |
| `backend/src/main/java/cn/between/content/MentionService.java` | 编辑补选提及时合并已有提醒，避免重复和已读状态回退。 |
| `backend/src/test/java/cn/between/CircleInteractionIntegrationTest.java` | 补通知合并回归，圈子互动共 16 项。 |
| `backend/src/test/java/cn/between/NotificationPreferencesIntegrationTest.java` | 根据已入库订阅时间生成后续事件；旧事件留出明确间隔，安静时段基于事件日期构造，避免时钟精度和日期影响。 |
| `frontend/tests/circle-interactions.spec.ts` | 补完整草稿恢复、发布和手机回复提及流程，覆盖 6 条端到端用例。 |
| `frontend/src/styles/circle-interactions.css` | 加深回复对象文字颜色，手机回复和投票操作适配窄屏。 |
| `frontend/src/components/CircleChecklists.vue` | 两处多行模板事件提取为函数，修复圈子页编译错误。 |

邮件测试保留原业务断言，调整的是事件时间安排。订阅时间入库按微秒处理，测试立即调用系统时钟可能落在同一精度区间，造成旧事件混入或新事件被过滤；现在统一以持久化订阅时间之后 1 秒生成后续事件。

## 最终补充：整仓固定副本验证

副本位于 `runtime/circle-interactions-validation-20261126/integrated-snapshot/`，建立于 2026-11-26 11:31:54（Asia/Shanghai）。包含足迹、账本、清单、时间胶囊及 V35、V40、V41、V42 迁移，没有排除功能源码；随后仅同步工作区已有的 `FootprintIntegrationTest.java` 修正。

| 验证 | 最终结果 | 证据（相对整仓固定副本） |
| --- | --- | --- |
| 后端完整 H2 `verify` | 实际执行 388 项，359 项按条件跳过；失败 0、错误 0，报告总计 747 项。 | `backend-h2-summary.json`、`backend-verify-final.log`、`backend-h2-reports/` |
| 真实 MySQL | 圈子互动 16 项、通知偏好 15 项，共 31 / 31 通过；仅连接独立测试库。 | `mysql-interactions-notifications.log`、`backend/target/surefire-reports/` |
| 前端测试 | 48 个文件，293 / 293 通过。 | `frontend-tests.log` |
| 前端生产构建 | 类型检查、Vite 构建、入口资产校验通过。 | `frontend-build.log`、`runtime/frontend-build-latest.json` |
| Chromium 端到端 | 草稿提及、回复定位、投票、置顶及手机流程共 6 / 6 通过，无跳过和 flaky。 | `browser-final.log`、`browser-result.json` |

整仓后端首轮出现的 5 项足迹测试失败，来自活动测试时间没有精确到分钟，以及直接 JDBC 改库后未清理 MyBatis 会话缓存。工作区已有对应修正，定点同步到副本后完整回归通过，业务断言保留。

浏览器使用专用端口 18117 / 5217；只在副本内同步运行脚本、Playwright 配置和测试的来源检查。初次启动检查仍引用 5187，统一至 5217 后 6 条业务流程全部通过。

整仓后端产物为该副本内 `backend/target/zhijian-api.jar`；前端产物由 `runtime/frontend-build-latest.json` 定位。`final-result.json`、`source-hashes.json`、`frontend-artifact-hashes.json` 和 `workspace-drift-at-final.json` 记录通过的源码、产物散列及与后续工作区的差异。验收期间账本、足迹编辑器和其他端到端脚本仍有并行改动，因此结果只对已固定的源码负责。没有把构建发布到正在使用的网站。

## 第一轮：圈子互动隔离副本验证

固定副本位于 `runtime/circle-interactions-validation-20261126/final-snapshot/`。

| 验证 | 结果 | 证据（相对固定副本） |
| --- | --- | --- |
| 后端完整 H2 `verify` | 实际执行 324 项；295 项按条件跳过；失败 0、错误 0。报告总计 619 项。 | `backend-h2-summary.json`、`backend-verify-accepted.log` |
| 圈子互动 H2 集成测试 | 16 / 16 通过，包含成员、跨圈、屏蔽、审核、归档与通知合并。 | `backend/target/surefire-reports/TEST-cn.between.CircleInteractionIntegrationTest.xml` |
| 邮件偏好测试 | 常规 15 / 15 通过；5 个时间敏感用例各重复 40 次，加其他 10 项，共 210 / 210 通过。 | `mail-timing-diagnostic/target/surefire-reports/TEST-cn.between.NotificationPreferencesIntegrationTest.xml` |
| 真实 MySQL 圈子互动 | 16 / 16 通过，仅连接独立 `zhijian_test_db`。 | `mysql-circle-interactions-final.log`、`backend/target/surefire-reports/TEST-cn.between.MySqlCircleInteractionTest.xml` |
| 前端测试 | 45 个文件，274 / 274 通过，使用 `npx vitest run --maxWorkers=2`。 | `frontend-tests-final.log` |
| 前端生产构建 | 类型检查、Vite 生产构建和入口资产校验通过。 | `frontend-build.log`、`runtime/frontend-build-latest.json` |
| Chromium 端到端 | 6 / 6 通过，无跳过、重试成功或意外失败。 | `browser-result.json`、`browser-accepted.log` |

前端测试曾在并行构建负载下发生启动用例超时，限制测试 worker 为 2 后全套通过。

## 构建产物

- 后端：`runtime/circle-interactions-validation-20261126/final-snapshot/backend/target/zhijian-api.jar`。
- 前端：固定副本内 `runtime/frontend-build-latest.json` 指向已校验的静态文件目录。构建使用 `--stage-only`，没有替换正在使用的网站文件。
- `source-hashes.json`、`scope-current-comparison.json`、`final-result.json` 记录固定源码、当前工作区对比和产物散列。

## 验证范围与并行改动

上述结果对应固定验收副本。后端基线迁移到 V34，覆盖本轮 V32 圈子互动；没有纳入并行开发的足迹、账本、清单与时间胶囊后端模块。前端复制验收时源码，仅移出当时尚缺配套文件且未接入页面的 `CircleLedgers.vue` 和 `LedgerExpenseEditor.vue`；工作区原文件保留。

验收期间三个并行迁移最初都使用 V35，整仓启动因此失败；之后工作区已出现独立的 V35、V40、V41、V42。工作区还对 `PostService.java` 的动态读取、收藏和收藏夹事务隔离进行并行调整，这部分不属于已验证副本。

本轮圈子互动关键源码与固定副本的一致性已核对。固定副本通过不代表最新整仓所有并行模块已经联合验收。当前记录用于本轮功能的本地验收，没有远程部署、发布、真实邮件发送或给朋友发送邀请。
