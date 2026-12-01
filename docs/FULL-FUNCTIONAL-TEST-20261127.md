# 全功能测试记录（2026-11-27）

## 范围与执行方法

本轮从 2026-11-27 09:17（北京时间）的工作区创建独立源码快照，执行后端全量测试、真实 MySQL 功能与并发测试、前端单元测试和构建、维护脚本测试以及浏览器功能回归。回归发现的修复按批同步至快照后复测，测试重点包括登录与账号安全、圈子成员权限、内容和附件权限、邀请审批、协作与并发、收藏通知、公开分享、活动及扩展模块。

所有数据写入均限制在隔离 H2 内存库或新建的一次性 MySQL 容器；不读取真实邮件配置，不向外部地址发信，不更改日常数据库，不部署远程服务。

## 判定规则

- 通过以本轮实际执行结果和原始测试报告为准；历史验收不作为本轮通过依据。
- 条件跳过、未执行及环境阻塞分别列出，不计作通过。
- 缺陷须区分业务问题、测试用例失效和测试环境问题，并保留复现信息。
- 对源码快照与最终工作区进行内容校验；如发生并行修改，明确结果适用范围。
- 浏览器自动化覆盖不能代替真实手机、真实邮件投递及生产环境验收。

## 执行结果

本轮快照范围内的回归已完成；下面各项均有本轮退出码及报告支持。**这些结果不等于执行期间持续变化的整个工作区已完成全量验收。** 原始输出仅保留在已忽略的 `runtime/full-functional-20261127/`，不提交运行日志、临时凭据或数据库。

| 验证项 | 实际结果 | 原始证据（相对于上述运行目录） |
| --- | --- | --- |
| 后端全量测试与打包 | 总计 1077：547 实际通过、530 条件跳过；失败 0、错误 0，退出码 0 | `backend-h2.log`、`backend-h2-status.json` |
| 回忆小游戏补充测试 | 10 通过，失败/错误/跳过均为 0 | `backend-memory-game.log` |
| 真实 MySQL 功能及并发测试 | 531 通过，失败/错误/跳过均为 0 | `mysql-all.log` |
| 真实 MySQL 运维及小游戏隔离补测 | 21 通过，失败/错误/跳过均为 0 | `mysql-operations-isolated.log` |
| MySQL 语音备忘迁移测试 | 2 通过，失败/错误/跳过均为 0 | `mysql-migration.log`、`mysql-migration-reports/` |
| 快照前端全量单测 | 63 个测试文件，388 通过，失败 0 | `frontend-unit-final-results.json`、`frontend-unit-final.log` |
| 当时工作区前端全量单测 | 93 个测试文件，602 通过，失败 0；11:02 完成 | `frontend-current-results.json`、`frontend-current.log` |
| 公告及写作组件修复后补测 | 2 个测试文件，44 通过 | `frontend-modal-current.log` |
| 快照类型检查、构建及产物校验 | 通过，包含忙碌弹窗焦点修复 | `frontend-build-modal-final.log`、`frontend-build-modal-final-status.json` |
| 最新工作区类型检查、构建及产物校验 | 11:35 完成，退出码 0；使用 `--stage-only`，未替换网站 | `frontend-current-build-verified.log`、`frontend-current-build-verified-status.json` |
| Node 维护脚本 | 20 通过，失败/跳过均为 0 | `scripts-node.log` |
| PowerShell 维护脚本 | 5 组全部退出码 0，覆盖进程、邮件环境、私密浏览器、数据库与网络启动检测 | `script-*-status.json`、对应 `.log` |
| 浏览器回归 | 快照 51 个测试文件，共 190 项用例经分轮复测全部通过，跳过 0 | `browser/*/status.json`、`browser/*/results.json`，以及下面的管理端拆分证据 |

不同测试批次可能覆盖相同功能或用例，不把这些数字相加作为不重复测试数量。530 项条件跳过不计为通过，真实 MySQL 测试结果单独列示。

### 浏览器统计与最后一次复测

- 其余 50 个测试文件合计 184 通过，各文件退出码均为 0。
- 管理端最近一次完整 6 项运行中有 5 项通过；剩余的发布弹窗用例修复测试前置条件后单独复跑，1 项通过、退出码 0，11:35 正常结束。合计为 `184 + 5 + 1 = 190`，不称为“一次完整运行 190 项全绿”。
- 管理端前 5 项的报告保存在 `admin-prior-attempt/results.json`；最后 1 项报告为 `browser/admin-experience/results.json`。当前管理端状态文件只表示最后的 1 项，不能直接把各目录状态相加而漏掉此前的 5 项。汇总及用例名称见 `verification-summary.json`。
- 回收站最后复跑 2 项通过；时间轴与公告最后一组 5 项通过，包含异步选项、键盘操作及关闭正文后的已读回写。证据分别为 `browser/record-protection/`、`browser/timeline-visual/`。

## 本轮修复与复测

### 业务与可访问性问题

- `frontend/src/style.css`：约束圈子工具菜单最大宽度，保留换行，避免窄屏横向溢出。
- `frontend/src/components/FilterSelect.vue`：向上展开的筛选浮层以底边定位，异步选项更新后重新计算位置；键盘导航仅滚动选项面板。
- `frontend/src/components/AnnouncementTimeline.vue`：正文关闭后，已发出的已读请求成功仍更新同版本列表与铃铛状态，避免迟到响应重新打开正文；组件卸载后忽略迟到结果。
- `frontend/src/components/BaseModal.vue`：忙碌期间为内容区提供临时 `tabindex`；控件禁用且焦点失效时回收到内容区，Tab 从失效焦点重新进入有效控件序列。忙碌结束后撤销额外停靠点。保留工作区同时加入的其他弹窗行为。
- 设计与接口边界已记录在 `docs/design/界面层级与移动端适配.md` 的“2026-11-27 全功能回归收尾”；这些修复没有新增接口或放宽成员权限。

### 测试适配与环境问题

- 圈子管理与工具入口改为菜单后，相关浏览器用例通过 `frontend/tests/helpers/circle-navigation.ts` 操作真实入口；不通过删除断言规避页面行为。
- `frontend/tests/admin-experience.spec.ts`：拦截自动保存请求，稳定复现全部控件禁用的忙碌状态；用 `390 × 480` 视口先断言内容确有溢出，再验证 Tab 焦点、方向键滚动及 WCAG 2 A/AA 自动检查无违规。此前 `390 × 844` 下 `scrollTop` 不变的失败属于缺少实际溢出前置条件。
- 保存请求拦截在 `finally` 中释放，断言失败也执行路由清理，避免页面关闭时挂起。最终通过运行仍包含浏览器退出耗时，不能用单项耗时推算整站响应性能。
- 一轮复跑在隔离后端就绪前超时，未运行新断言，不计作功能失败或通过；延长该临时运行器就绪等待上限后，后续复跑正常完成。
- 当前工作区构建中曾短暂出现 `FeedView.vue` 的 `Duplicate attribute.`；核对时最新文件已无重复属性，没有覆盖其他任务的修改，11:35 的新构建已通过。失败尝试保留在 `frontend-current-build-final.log`，最终判定以 `frontend-current-build-verified-status.json` 为准。

## 源码漂移与验收边界

- 11:38 再次生成哈希清单：相对初始工作区清单，有 465 个源码或相关资源文件新增/变化，删除 0。这包含并行任务改动，不能都归为本轮修复。明细见 `source-drift-final.json`，核对清单见 `frontend-current-verified-manifest.json`。
- 浏览器测试目录从快照的 51 个文件增至工作区的 69 个文件。新增 18 个文件为：`accessibility.spec.ts`、`account-security-hardening.spec.ts`、`action-undo.spec.ts`、`browsing-memory.spec.ts`、`circle-home-hierarchy.spec.ts`、`circle-organization.spec.ts`、`deletion-protection.spec.ts`、`draft-autosave.spec.ts`、`error-feedback.spec.ts`、`image-loading.spec.ts`、`notification-categories.spec.ts`、`notification-grouping.spec.ts`、`notification-navigation.spec.ts`、`post-detail.spec.ts`、`publish-flow.spec.ts`、`publish-preflight.spec.ts`、`search-experience.spec.ts`、`touch-gestures.spec.ts`。它们未纳入本轮 190 项快照回归，不据此推断其他任务是否已单独验收。
- 工作区 602 项单测仅对应 11:02 那次执行的代码；11:35 的构建通过也不能替代之后新增功能的单测、后端或浏览器验收。
- 隔离 MySQL 的实际 Flyway 历史最高为 **V67**，见 `mysql-schema.txt`。11:39 核对当前 MySQL 迁移目录已到 V79，未发现重复数字版本号；**V68 及以后迁移不在本轮数据库通过结论内**，目录无重复不代表升级链路已通过。
- 最新工作区后端发生多处并行修改，没有将快照后端与 MySQL 结果冒充为最新后端全量通过。后续如需对当前整体版本放行，需固定源码版本，再执行对应后端、迁移和新增浏览器用例。
- 本轮未验证真实手机安装与触控、真实邮件服务投递、生产配置或生产升级。测试邮箱仅为本机捕获服务，不向外部发信。未部署远程服务、未替换现有网站产物。

## 结论

快照范围的功能、权限与浏览器回归，以及发现问题的复测已完成；最后的忙碌弹窗用例和最新工作区构建均已取得成功退出结果。当前工作区因持续并行修改，只能按上述批次和范围引用通过结论，不能据此宣称所有新代码及 V68+ 迁移均已验收。
