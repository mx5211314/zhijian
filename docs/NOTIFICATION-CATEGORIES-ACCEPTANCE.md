# 通知分类验收记录（2026-11-27）

通知分类及本轮入圈申请已读修复已完成本地验收。设计与接口见 `docs/NOTIFICATION-CATEGORIES.md`，实际未读和分类批量已读规则见 `docs/NOTIFICATION-UNREAD.md`。本记录中的时间均为北京时间。

## 最终结果

| 检查 | 结果 | 本地证据 |
| --- | --- | --- |
| 前端完整测试 | 96 个文件、615 项通过 | `runtime/notification-categories-20261127/frontend-unit-final.log` |
| 前端类型检查与生产构建 | `node scripts/build-frontend.mjs --stage-only` 退出码 0，类型检查、Vite 构建及资源校验通过 | `runtime/notification-categories-20261127/frontend-stage-final.log` |
| 后端完整回归 | 136 个测试集、1350 项：708 项执行通过、642 项跳过；失败 0、错误 0 | `runtime/notification-categories-20261127/backend-suite-final.log` 及 `backend-final-1147/target/surefire-reports/` |
| 独立 MySQL | 51 项通过、无跳过：活动 19、分类 9、合并 12、未读 11 | `runtime/notification-categories-20261127/mysql-final.log` |
| Chromium 浏览器 | 4 项通过、失败 0、跳过 0、重试后通过 0，19.7 秒 | `runtime/notification-categories-20261127/browser-final-confirmed.log`、`browser-report.json` |

最后一轮后端完整测试于 11:56:26 完成，进程退出码 0；已核对全部 136 份报告均来自最后一轮，没有混入上次失败报告。642 项跳过原因均为未启用 `BETWEEN_MYSQL_TEST`，不计为通过。MySQL 单独执行的 51 项仅证明表列专项，不代表全部 MySQL 测试均已执行。

## 本轮修复与覆盖

- 入圈申请已读原先通过 `JdbcTemplate` 插入，不能使 MyBatis 当前事务的查询缓存失效；查询参数相同时，重复读取可能继续返回写入前的未读记录，进一步触发重复主键写入。`JoinRequestService` 改用 `CircleJoinRequestMapper.markRead`，由 Mapper 写入使缓存失效。身份和可见性仍在写入前重新校验，不改变审批结果或其他管理员的阅读状态。
- `NotificationUnreadIntegrationTest.repeatedManagerReadWithinOneTransactionDoesNotReuseUnreadCache` 固定时钟，使查询参数稳定相同。旧实现已稳定复现“已读后仍计为未读”的失败；修复后的 H2 与 MySQL 均通过。测试同时验证第二次提交为 0、已读记录只有一行、另一管理员仍未读、申请仍为 `PENDING`。
- 增加 `MySqlNotificationUnreadTest`，并纳入 `scripts/test-notification-categories-mysql.mjs`，将本次 MySQL 验证从 40 项扩展到 51 项。
- 浏览器验证七个主要分类切换及刷新后保留分类，在 1440、768、390、320 宽度及大字模式下无横向溢出，分类按钮保持完整标签且高度不小于 44 像素。
- 浏览器通过真实报名、重复相同状态不重复通知、报名撤回、当前报名已读和评论/提及未读隔离。已读断言要求本次活动恰有一项且为已读，避免空列表误判通过。
- 浏览器验证加载失败后的重试，并使用受控延迟响应：报名列表仍在请求时切换到账号安全，随后释放旧响应，安全列表保持正确且报名列表不恢复。
- 浏览器通过真实评论、提及和共同补充分类展示，以及打开评论后不消耗其他分类未读。

## 副本与并行修改边界

- 后端最终完整回归使用 `runtime/notification-categories-20261127/backend-final-1147`。副本中曾有归档后仍将已归档圈子提交到活动圈子排序接口的旧测试夹具；同步当前源码中已存在的修正后重新执行全部测试，没有放宽业务权限或修改数据库约束来绕过失败。
- 收尾时已逐项比较入圈申请 Service/Mapper、通知 Controller、合并 Controller、通知 Mapper、活动 Service、提醒 Service、未读测试和分页测试，均与最后一轮后端验证副本一致；入圈申请修复及回归测试也与 MySQL 副本一致。
- 浏览器后端使用专用 JAR 和内存库，前端使用专用 Vite 端口。通知分类、合并、报名相关的后端文件与浏览器副本一致。最终 Mapper 已读修复另外由 H2/MySQL 验证，浏览器四条流程未覆盖该项管理员已读缓存回归。
- 前端测试、构建和浏览器验收期间存在其他任务的并行修改；上述结果对应各次执行时的源码和所列副本，不能视为未来持续变化的整个工作区已经同步验收。
- 普通前端构建已完成编译，但替换运行目录中的已有文件时遇到 `EPERM`。最终改用现有 `--stage-only` 模式通过完整构建和资源校验，没有把文件占用当作构建成功，也没有继续强制替换运行站点。最终可用暂存构建位于 `runtime/frontend-builds/2026-11-27T03-53-30.814Z-adf28ed9-ba7e-46f1-8c38-5adc2cc8d785/dist`。

## 复现入口

从项目根目录执行：

```powershell
# 完整前端测试与只构建、不替换运行目录。
node frontend/node_modules/vitest/vitest.mjs run --root frontend --maxWorkers=2 --no-file-parallelism
node scripts/build-frontend.mjs --stage-only

# 独立 MySQL：自动创建一次性容器和副本，完成后清理容器及凭据。
node scripts/test-notification-categories-mysql.mjs

# 后端完整测试；也可将 -f 指向保留的独立验证副本。
./backend/mvnw.cmd -f backend/pom.xml -q test

# 浏览器：需先构建配置中指定的独立 JAR，且专用端口空闲。
node frontend/node_modules/@playwright/test/cli.js test --config=frontend/playwright.notification-categories.config.ts
```

常规浏览器配置启动前端 5196、后端 18216；已有自行管理的相同专用服务时，可使用本地保留的 `runtime/notification-categories-20261127/playwright-reuse.config.ts`，它不再启动服务。JDK 需为 Java 21，MySQL 专项需要 Docker。

本次未部署远程服务、未升级或清空开发主库、未修改生产配置。临时 MySQL 容器及凭据已清理，专用前端 5196、后端 18216 验收服务已停止；普通构建发布失败留下的本次单个临时文件已删除。日志、测试数据和构建副本保留于 Git 忽略的 `runtime/` 中，不纳入提交。

## 重启后当前运行服务复验（2026-11-27）

用户重启服务后，于北京时间 13:13—13:27 对实际运行入口复验。本轮直接使用 MySQL API 18082、开发前端 5173 及网站构建入口 3000，不启动此前的独立 H2 验收服务。网站构建时间为 13:04:23，后端启动日志显示 13:02:15 就绪，当前 MySQL 迁移版本为 79；迁移由用户本次启动流程执行，本轮验证未手工修改迁移或数据库结构。

- 浏览器全部使用新建的无痕上下文，未使用用户现有浏览器配置或登录状态；本轮为无界面 Chrome 自动化。
- 当前运行 JAR 中 11 个通知、申请、报名核心类与前述后端完整回归副本逐字节一致。网站 manifest 中 152 个资源均返回 200、内容与已发布磁盘文件一致。
- 实际构建页面的七类切换和刷新保持分类通过；1440、768、390、320 宽度及大字模式通过，320 宽度截图已检查，标签完整、无横向溢出。
- 管理员标记入圈申请已读连续返回 1 条、0 条，另一管理员未读数不变，申请仍为 `PENDING`。本轮为跨 HTTP 请求验证；同事务固定时钟缓存回归仍以此前 H2/MySQL 测试为证据。
- 使用独立测试账号完成真实评论、提及和共同补充；分类展示正确，打开评论后仅对应评论已读，提及与补充保持未读。
- 真实报名重复提交相同状态只产生 1 条通知；页面标记后明确核对对应活动通知为已读，其他分类未读不变，撤回可见。
- 无痕上下文内注入失败及延迟响应，验证重试成功，切到账号安全后旧报名响应不恢复旧列表。故障只作用于该浏览器上下文。
- 未登录请求返回 401、跨账号读取通知返回 404；报名者被移出后报名通知隐藏，被移出成员无法读取圈内记录、活动和自己的对应通知。仍在圈内的接收者可以继续读取历史评论通知，与现行权限规则一致。
- 开发前端 5173 单独完成无痕登录和通知页分类检查；浏览器未捕获页面脚本异常。
- 配置中的公网入口 `http://xin521.zh.kg/` 首页、通知页、健康检查、版本 API 均返回 200，公网和本机版本一致；公网登录 API 也成功。但无痕 Chrome 的公网页面导航返回 `net::ERR_BLOCKED_BY_CLIENT`，所以公网浏览器整页验收未通过，不计入成功结果。另行探测 HTTPS 返回 `ERR_SSL_TLSV1_UNRECOGNIZED_NAME`，本项目当前配置入口为 HTTP。

过程中的两项测试问题均保留原始证据：首次将“发送者退圈”错误等同“接收者失去权限”，修正为验证接收者成员权限后复验通过；注册达到当前服务的频率限制后等待原有窗口结束，未修改或绕过限流设置。

最终功能流程中 8 组检查通过，公网浏览器导航 1 组未通过；后续开发入口、四个健康入口及公网版本一致性共 6 项补充检查通过。原始结果见 `runtime/notification-restart-20261127/result.json`、`supplemental-result.json`，资源和类核对分别见 `manifest-audit.json`、`runtime-class-audit.json`。本轮没有重跑此前完整测试套件，不能将本轮冒烟检查表述为一次新的全量回归。

两轮验收使用专门新建的测试账号和圈子，未使用已有用户的圈子或内容；测试圈子已归档、活动已取消、待审申请已撤回，最终复跑的两条测试记录已移入回收站。首次权限断言中断前创建的一条测试记录保留在已归档测试圈子内，测试账号和正常审计数据保留于开发库；未清空数据库。仅用于本轮重试的临时测试凭据文件已删除。现有网站服务保持运行；本轮未改业务源码、未部署远程服务。
