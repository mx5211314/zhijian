# 通知未读统计与分类已读验收记录

日期：2026-11-27，时间采用北京时间。设计与接口见 [通知未读统计与分类已读](NOTIFICATION-UNREAD.md)，逐条通知定位见 [通知定位](NOTIFICATION-NAVIGATION.md)。

## 完成的行为

- 顶部铃铛、侧栏、通知分类共用实际未读统计，计数覆盖服务端全部可见通知，不受当前加载页数或主动提醒开关限制。朋友互动聚合不重复计入总数。
- 评论、回复、提及、共同回忆补充同时提供逐条打开后自动已读和“标记当前分类已读”。统计未就绪、无未读或正在提交时禁用批量按钮。
- 分类批量已读使用服务端当前用户的可见未读快照，覆盖尚未加载的通知，保留其他分类、其他用户及本次快照之后的新通知。活动与纪念日、时间胶囊的原批量入口也调用统一分类接口。
- 每 30 秒静默刷新计数，后台页面暂停；失败保留最后成功数字。刷新不重新挂载编辑器、不改变正文、光标、焦点或滚动位置。退出、换号及迟到请求有状态隔离。
- 管理员阅读入圈申请与审批分离，各管理员独立已读。同一事务连续读取和重复提交不复用写入前的 MyBatis 查询缓存。
- 公告按修订版本记录阅读状态，后续修订重新计入未读。

## 关键改动位置

| 文件 | 用途 |
| --- | --- |
| `backend/src/main/java/cn/between/notification/NotificationUnreadService.java`、`NotificationUnreadController.java` | 统一统计、分类快照和批量接口 |
| `backend/src/main/java/cn/between/circle/JoinRequestService.java`、`backend/src/main/java/cn/between/persistence/CircleJoinRequestMapper.java` | 管理员独立阅读、Mapper 写入与事务内缓存失效 |
| `frontend/src/lib/notification-unread.ts`、`frontend/src/stores/notification-unread.ts`、`frontend/src/App.vue` | 统一请求、刷新与竞态隔离，以及现有内容阅读状态同步 |
| `frontend/src/components/NotificationCategoryRead.vue`、`frontend/src/views/NotificationsView.vue` | 保留互动类别的统一批量入口及逐条阅读提示 |
| `frontend/src/components/CapsuleNotices.vue`、`OccasionNotices.vue` | 原批量入口改为完整分类范围 |
| `backend/src/test/java/cn/between/NotificationUnreadIntegrationTest.java`、`MySqlNotificationUnreadTest.java`、`frontend/src/stores/notification-unread.test.ts`、`frontend/tests/notification-navigation.spec.ts` | 权限、分类隔离、事务缓存、竞态及浏览器回归 |

## 自动验证结果

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 前端全量单元测试 | 96 个文件、617 项全部通过 | `runtime/unread-restart-frontend-final-tests.log`，13:39:56 开始 |
| 前端类型检查与生产构建 | 构建脚本内 `vue-tsc -b`、Vite 编译及发布资源校验全部通过；采用 `--stage-only` | `runtime/unread-restart-build.log` |
| 后端全量测试 | 137 个测试类、1352 项；709 项执行通过、643 项条件跳过，0 失败、0 错误 | `runtime/notification-unread-restart-20261127/backend/target/surefire-reports/`、`runtime/unread-restart-backend-tests.log` |
| 未读后端专项 | 11 项执行通过，包含管理员同事务重复已读缓存回归 | `cn.between.NotificationUnreadIntegrationTest` 的 Surefire 报告 |
| 独立真实 MySQL 专项 | 活动 19 项、通知分类 9 项、合并通知 12 项、未读统计 11 项，共 51 项执行通过，0 跳过、0 失败 | `runtime/unread-restart-mysql-tests.log`、`runtime/notification-categories-20261127/mysql-backend-1795757404512/target/surefire-reports/` |
| 生产构建浏览器导航回归 | 6 项通过，0 失败、0 跳过、0 不稳定、0 全局错误；进程退出码 0 | `runtime/unread-restart-navigation-tests.log`、`runtime/notification-unread-restart-20261127/browser-report.json`，13:52:16 开始 |

643 项条件跳过不计为通过；独立 MySQL 的 51 项为另一次实际执行。后端采用重新编译的独立副本，避免旧 `target/` 残留迁移导致 Flyway 版本重复。

浏览器回归涵盖嵌套回复定位、绘制后逐条已读、返回与前进保留分类、解析与详情失败重试、提前关闭及迟到响应、失效目标与保存失败、多页分页和滚动恢复、直接访问通知地址、桌面铃铛入口与窄屏无横向溢出。

## Codex 浏览器实测

先在原 5174 演示实例验证：评论未读从 1 变成 0，共同回忆补充仍为 2，总数从 14 变成 13。随后该临时实例停止响应，写作弹窗的模块请求失败，因此输入保留一项转到固定生产构建继续验收。

后续使用前端预览 5219、后端 18229 和独立 H2 内存库，不将此次输入验收记为主站 MySQL 运行环境验收：

1. 打开写作弹窗，输入“通知刷新期间保留的输入，光标停在这里。”；实际 DOM 中焦点为 `TEXTAREA`，选区为 `[19, 19]`，页面滚动为 0，打开的对话框为 1，铃铛显示 2。
2. 通过独立接口会话产生真实的新评论，等待页面正常静默刷新；铃铛变成 4，正文、选区 `[19, 19]`、焦点、滚动和对话框数量全部保持不变。此时新增登录安全提醒也计入总数，因此总数增加 2。
3. 从原光标继续输入“新通知到了，继续写。”，正文完整连接，选区变成 `[29, 29]`，仍聚焦同一文本框。
4. 评论分类点击“标记当前分类已读”：评论 1 → 0、共同回忆补充仍为 1、账号安全仍为 2，总数 4 → 3；按钮继续显示并变为禁用。
5. 朋友互动聚合点击同一入口：共同回忆补充 1 → 0、账号安全仍为 2，总数 3 → 2；聚合未读归零，按钮继续显示并禁用。

页面实测数值另存于 `runtime/notification-unread-restart-20261127/manual-browser-evidence.json`，来源为本轮 Codex 浏览器 DOM 读取，不作为 Playwright 自动用例计数。

## 验证副本与边界

- 固定前端产物为 `runtime/frontend-builds/2026-11-27T05-30-09.116Z-f20e12a0-ff12-450e-9e95-938880b0e131/dist/`。浏览器专项运行的是该生产构建。
- 后端测试与浏览器 JAR 位于 `runtime/notification-unread-restart-20261127/backend/`。收尾比较了未读 Service/Controller、通知 Mapper、申请 Service/Mapper、安全提醒 Service、未读专项测试，共 7 个文件，均与验证副本内容一致。
- 浏览器原测试固定使用 5207，但该端口已有其他服务。本轮在忽略的运行目录复制测试，只替换导入路径和 `baseURL` 为 5219，保持 6 项业务断言不变；没有停止或复用其他任务的 5207 服务。
- 工作区存在其他任务并行修改；以上结果对应列出的源码副本、构建产物和执行时点。既有验收文档中的其他构建或实际运行站点结论仍按各自版本解释。
- 临时 MySQL 容器与凭据已由专项脚本清理。日志、构建和测试数据位于 Git 忽略的 `runtime/`，不纳入提交。
- 收尾已停止本轮前端预览 5219、后端 18229，并清理临时接口会话文件；两个端口均已停止响应。日常开发入口 5173 的就绪检查仍返回 200，`status` 为 `UP`。
- 本轮未部署远程服务、未替换运行网站构建、未修改生产配置，未手工升级或清空开发主库。
