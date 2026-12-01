# 长期保存模式与反馈、帮助中心：本地验收记录

## 交付范围

- 入口为“我的空间 → 更多空间工具 → 长期保存模式”，地址为 /preservation。
- 提醒设置、记录保护、圈子归档与恢复、可信联系人请求和通用提醒、完整 ZIP、暂时停用和恢复、30 天删除等待期及取消均有对应前后端实现。
- 导出以临时 ZIP 文件流式下载，不对附件总量静默截断；原权限内应导出的附件缺失或大小变化时整体失败，不签发删除回执。临时文件在下载流关闭、生成异常或数据库回滚时清理。
- 到期注销按账号分别提交；失败账号完整回滚，其他账号继续。个人私密正文、凭据及独占附件按设计清除，共同记录和圈友补充按原权限保留并匿名署名。物理文件在数据库提交后经可重试队列删除。
- MySQL 生命周期时间字段使用 JDBC 的 LocalDateTime 类型读取，防止本机时区叠加 8 小时。旧迁移文件没有为通过测试而修改。
- 登录、公共页面及保存页面不启动通知和首页偏好读取。普通业务路由检查完成后才恢复后台读取；离开时清空结果并停止轮询，迟到响应不复原旧数据。
- 反馈与帮助中心复核包括反馈图片、管理员回复、用户补充与重开、帮助搜索与草稿隐藏、管理权限、公告关联和文档下线。

## 已通过的验证

| 验证 | 结果与范围 |
| --- | --- |
| 前端单元测试 | 107 个测试文件、673 项全部通过，含新增的受限路由后台读取测试 |
| 类型检查与正式构建 | vue-tsc 与 Vite 均通过，使用 stage-only 隔离构建，不替换在用网站 |
| 后端全量测试 | 1555 项中 829 项执行通过、726 项条件跳过，失败与错误均为 0；跳过项不计入通过 |
| 后端相关回归 | 93 项中 91 项执行通过，失败与错误均为 0；2 项仅 MySQL 运行的升级测试在 H2 中跳过，并在隔离 MySQL 单独通过 |
| 注销文件回滚补验 | 2 项全部通过；注入数据库异常后图片行、原图和导出回执仍保留且无文件删除队列；重试提交后才删除图片 |
| MySQL 8.4 | 48 项接口、权限及并发测试，加 2 项增量升级测试，全部通过、无跳过；临时容器与凭据已清理 |
| 浏览器 | 6 项全部通过：反馈 2 项、帮助中心 3 项、长期保存完整闭环 1 项 |
| 窄屏和交互 | 320 / 390 / 430 / 1440px；检查横向溢出和按钮触摸高度、活动及受限状态；桌面与手机各完成一次截图检查 |
| 可访问性与隐私 | 保存页 WCAG 2 A / AA 自动检查通过；日期文字对比度已修正；浏览器无脚本异常，受限登录与焦点切换无意外 423 后台请求 |

并发测试在调度已经读取旧候选后，分别设置保护标记、关闭自动清理、归档圈子、增加评论，再检查调度持锁后重新判断且不误删。增量升级从旧版本保留原用户与正文，检查新保存设置默认值、活动时间及重复迁移幂等。

## 复跑入口

在工作区根目录运行 MySQL 验收：

~~~powershell
node scripts/test-preservation-mysql.mjs
~~~

在 frontend 目录运行前端验证：

~~~powershell
npm test
npm run typecheck
npm run build -- --stage-only
~~~

浏览器验收使用独立的 5296 / 18396 端口，先在隔离后端副本打包，再在 frontend 目录运行：

~~~powershell
$env:PRESERVATION_E2E_BACKEND='runtime/preservation-validation/backend'
npx playwright test --config playwright.preservation.config.ts
~~~

隔离副本必须从当前 backend/src 与 backend/pom.xml 刷新后重新打包，不能把旧 JAR 的通过结果当作新代码验收。后端相关回归可在 backend 目录运行：

~~~powershell
./mvnw.cmd -o -B '-Dtest=PreservationIntegrationTest,PreservationDeletionFailureTest,PreservationFileCleanupTest,PreservationConcurrencyTest,PreservationMigrationTest,HelpCenterIntegrationTest,HelpCenterMigrationTest,FeedbackIntegrationTest,FileLibraryIntegrationTest,AccountSecurityIntegrationTest,AccountDeviceIntegrationTest,TimeCapsuleIntegrationTest' test
./mvnw.cmd -o -B test
~~~

## 验收边界

- 本记录覆盖本地代码、隔离数据库和隔离浏览器。没有部署远程服务，没有替换在用前端产物，也没有给朋友发送邀请。
- 提醒与 30 天等待期使用可控时间和直接调用批次验收，没有等待真实 30 天或 1 年；未进行真实 SMTP 邮箱送达验收，不把配置或模拟结果表述为实际收件成功。
- MySQL 旧版本升级证据来自一次性隔离库；未对开发主库或生产库执行迁移、repair、清库或禁用校验，不能据此断言现有主库的历史冲突已消失。
- 本地日志、下载 ZIP、截图和构建产物位于已忽略的 runtime 或 target 目录，不纳入提交。

设计和接口见 docs/LONG-TERM-PRESERVATION.md；反馈和帮助中心约定见 docs/FEEDBACK-FOLLOWUP.md 与 docs/HELP-CENTER.md。
