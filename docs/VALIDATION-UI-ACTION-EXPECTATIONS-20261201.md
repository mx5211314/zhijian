# 界面动作与实际结果一致性验收（2026-12-01）

## 结论

所列 6 类体验和“阅读全文”细节已完成实现并通过本轮隔离验收。最终当前源码构建成功；同一构建对应的浏览器回归 18 项全通过；前端单元测试 687 项全通过；Java 21 后端回归 833 项通过、728 项按现有条件跳过，0 失败、0 错误。未发布到当前网站，也未部署远程服务、提交或推送。

## 逐项结果

1. **详情与长表单容器**：活动详情、记录详情、活动／纪念日详情和约定、纪念日、公告、足迹、路线等编辑器启用小屏全屏任务容器；简短的放弃编辑确认维持小弹窗。活动详情在 320、390、430px 实测为视口全宽且高 900px，1440px 实测为 850×810px 居中。补测短 560px 视口、内部滚动关闭命中、Tab 环回、保存与关闭按钮键盘焦点，以及 Escape 后入口焦点恢复。纪念日详情另有四档视口、提醒持久化和 Escape 焦点恢复实测。
2. **提醒即时保存**：活动／纪念日开关及提前时间在交互后请求保存；保存中控件不可重复触发；服务端确认后更新，失败时保持此前保存值并呈现原位反馈。浏览器验证 503 失败回滚、成功反馈、重新加载保留，以及纪念日 API 持久化。未更改另有明确保存动作的全站提醒设置。
3. **日历操作名称和结果**：按钮表明导出 .ics 文件，下载后告知用户须在日历应用确认导入；浏览器实测文件名及导出反馈。
4. **发布前检查**：发布预检不再向无照片记录常驻展示图片尺寸规格；照片选择后给出自动处理说明；具体超限照片仍以文件名及阈值拒绝。完整规格改为上传帮助内按需展开。保留既有上传阈值；原图过大、检查失败和重试也通过预检回归。
5. **右栏**：按页面及真实内容决定是否渲染右栏：无内容的新用户主页不留空模块，有浏览记录时显示有内容的模块；圈友无内容时不保留空壳；草稿、圈子、个人页和待办页不展示右栏。
6. **清单、报名和附件空态**：清单从零事项到首项、再删除最后一项，验证进度／筛选只在有事项时出现；零报名时收起名单，回复后恢复名单；附件无内容使用紧凑空态。
7. **长文入口**：核对“阅读全文”按钮仍打开原站内详情。

## 验收证据

- 设计说明：`docs/UI-ACTION-EXPECTATIONS-20261201.md`。
- 专用浏览器配置与场景：`frontend/playwright.action-expectations.config.ts`、`frontend/tests/action-expectations.spec.ts`。
- 最终隔离构建：`runtime/frontend-builds/2026-12-01T03-11-47.500Z-d5e4d5e6-722b-4091-b512-4282ff0bfee7/dist`；使用 stage-only 构建，不切换网站现有 `frontend/dist`。
- Playwright JSON 报告：`runtime/ui-action-expectations-20261201/browser-report.json`；统计为预期 18、意外 0、跳过 0、重试不稳定 0。
- 活动详情手机截图：`runtime/ui-action-expectations-20261201/browser-results/action-expectations-长详情与活动编辑器在手机全屏，滚动后关闭可达，简短确认保持小窗-visual-chromium/activity-mobile-320.png`。个人页 1440px 截图：`runtime/ui-action-expectations-20261201/browser-results/focus-feedback-身份信息紧凑连贯，资料操作去边框且真实记录提前，自定义照片保留-visual-chromium/identity-1440.png`；已各检查一次。
- 前端测试日志：`runtime/ui-action-expectations-20261201/frontend-test-final.log`。
- 后端测试日志和测试专用 JAR：`runtime/ui-action-expectations-20261201/backend-final-test.log`、`runtime/ui-action-expectations-20261201/backend/target/zhijian-api.jar`。比较了隔离副本与当前 `backend/src`、`backend/pom.xml`，内容相同；完整回归在 Java 21 + H2 隔离配置执行。728 项跳过是测试自身的条件性跳过，不计为通过。
- `git diff --check` 对本轮实现与测试文件无空白错误。

## 界限

本轮没有新增 API、数据库迁移或权限规则，也没有把隔离构建发布到本地网站。尚未执行 MySQL、真机浏览器或远端环境验收；这些不能由 H2 与桌面 Chromium 结果替代。
