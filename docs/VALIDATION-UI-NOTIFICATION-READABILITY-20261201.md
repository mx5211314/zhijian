# 通知可读性与预览减层验收（2026-12-01）

## 结果

通知专项最终浏览器回归 18 项全部通过；前端 109 个测试文件、688 项单元测试通过；类型检查和隔离生产构建通过；Java 21 后端测试实际执行 833 项通过、728 项 MySQL 条件测试跳过，无执行失败。

扩展旧回归为 25 项通过、1 项失败。失败是记录卡片资料布局的既有断言，并已用本轮改动前的构建复现；不能将该扩展批次描述为全绿。详见下方“独立记录”。

## 本轮改动

- `frontend/src/components/NotificationPreview.vue`：去掉常驻分组与分类的双层导航，保留“朋友互动／系统公告”入口，通过“筛选”访问全部 11 类；优先显示安全未读、朋友互动及其他未读，无未读默认朋友互动。筛选每次打开预览时收起。
- `frontend/src/components/NotificationCategoryRead.vue`：增加预览紧凑模式，有未读时显示“全部已读”，减少重复统计与说明。
- `frontend/src/components/NotificationGroupList.vue`：预览省略重复工具栏与合并说明，复用现有加载、重试和已读同步逻辑；通知集合变化时更新预览。
- `frontend/src/components/NotificationCategoryList.vue`：预览省略重复标题，必要摘要和时间使用具名样式，未读使用统一圆点。
- `frontend/src/styles/notification-readability.css`、`frontend/src/main.ts`：标题 14px 起、摘要及必要时间 13px 起、徽标 12px 起；未读增加实线和 8px 圆点；错误使用红字、浅红底和实线，保留成功反馈图标。窄屏支持换行，大字模式及系统字号通过 rem 放大。
- 更新通知预览相关旧浏览器用例，并新增 `frontend/tests/notification-readability.spec.ts` 与独立配置 `frontend/playwright.notification-readability.config.ts`。
- 设计和接口约定：`docs/UI-NOTIFICATION-READABILITY-20261201.md`。无新增后端接口、数据库迁移或权限规则。

工作区存在大量并行修改；以上仅列出本轮触及内容，不将其他任务的变更归入本轮。

## 验证证据

### 前端

- `npm run typecheck`：通过。
- `npm test`：109 个测试文件、688 项测试通过。日志：`runtime/ui-notification-readability-20261201/frontend-unit.log`。
- `npm run build -- --stage-only`：通过，包含 `vue-tsc -b` 和 Vite 生产构建。最终日志：`runtime/ui-notification-readability-20261201/frontend-build-final.log`。
- 最终受测构建：`runtime/frontend-builds/2026-12-01T05-25-08.608Z-dc8b337a-54f0-4bcf-9934-0a36be17af57/dist`。
- 最终浏览器执行：设置 `BETWEEN_NOTIFICATION_READABILITY_DIST` 为上述受测构建后运行 `npx playwright test --config playwright.notification-readability.config.ts`，18 项通过，0 失败、0 跳过、0 flaky。日志：`runtime/ui-notification-readability-20261201/browser-scope-final.log`；报告：同目录 `browser-report.json`。

已覆盖：

- 320 / 390 / 430 / 1440px，无页面横向溢出；手机触摸环境，铃铛入口至少 44px。
- 摘要及时间实际计算字号不少于 13px、徽标不少于 12px，长标题和元数据不横向挤出。
- 大字、高对比度、系统根字号 32px（200%）、强制配色；系统字号放大后内容仍可访问。
- 默认直接显示通知、安全未读优先、按需筛选全部 11 类；三位数未读数、矮窗口、筛选键盘操作与 Escape 返回焦点。
- 仅预览和切换分类无已读写入；“全部已读”同步卡片；再次打开筛选收起。
- 真实演示账号产生朋友评论，预览定位评论，内容绘制后标记已读，关闭返回原页；手机直达通知中心。
- 加载失败可重试，错误保留明确边线和文案；成功反馈保留勾形图标；保存失败保留表单输入。
- 桌面默认预览及 320px 大字高对比度场景的 axe WCAG 2 A/AA 扫描未检出违规。自动扫描不等同完整无障碍认证。
- 看图检查共两次：先检查桌面预览，再检查最终桌面与手机大字合成图。最终图：`runtime/ui-notification-readability-20261201/final-visual-check.png`。

### 后端

使用隔离源代码副本，Java 21 运行 Maven 测试，避免与并行任务争用后端 `target`。

- 总数 1561，失败 0，错误 0，跳过 728；实际执行通过 833。
- 所有跳过原因为：`Environment variable [BETWEEN_MYSQL_TEST] does not exist`。本轮未进行 MySQL 专项验收。
- 日志：`runtime/ui-notification-readability-20261201/backend-test.log`。
- 浏览器使用本轮隔离副本打包的 JAR：`runtime/ui-notification-readability-20261201/backend/target/zhijian-api.jar`。
- JAR SHA256：`736C461ECD7BF16E85B28F3E06CAAFDBB7C2A449E61A72186B191081DB360471`。
- 浏览器后端为本地独立演示实例，端口 18217；受测前端预览端口 5197，测试结束后由 Playwright 关闭。

## 独立记录：扩展旧回归

临时纳入 `frontend/tests/core-fixes.spec.ts` 后共 26 项，25 项通过；“记录信息同行、列表没有整屏占位，详情操作在桌面手机均不挤压”在第 63 行失败：期望 `.post-identity` 的 `display` 为 `flex`，实际为 `block`。

将前端改为本轮修改前已有的构建 `runtime/frontend-builds/2026-12-01T03-25-45.367Z-039cdcb0-1395-4f2a-b103-076220b924ef/dist`，单独复测该项，出现相同断言失败。证据：`runtime/ui-notification-readability-20261201/baseline-record-check.log`；扩展批次报告已保存为同目录 `expanded-browser-report.json`。

该失败涉及记录卡片布局，未修改其实现或放宽其断言。通知专项配置恢复为三个相关测试文件，最终 18 项重新完整通过。扩展批次中其余 7 项旧回归通过不等同整个 `core-fixes.spec.ts` 通过。

## 交付边界

代码、设计及验收记录已写入工作区；前端仅生成隔离受测构建，没有替换当前网站文件。未远程部署、未提交、未推送、未发送邀请。本轮是 Chromium 桌面与移动触摸模拟验收，未进行真实手机设备验收。
