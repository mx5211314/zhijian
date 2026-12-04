# 日常记录减负验收记录（2026-12-01）

## 结论

本轮八项体验调整已完成，前端 107 个测试文件、675 项测试全部通过；Java 21 后端套件共发现 1561 项，实际执行通过 833 项、跳过 728 项，失败与错误均为 0；隔离 Chromium 验收 23 项全部通过，无跳过、无重试、无不稳定用例。前端类型检查与隔离生产构建、后端打包成功。

本记录只覆盖下述改动与实际运行的用例，不将跳过的后端测试计为通过，也不代替 MySQL、真实手机或全部页面验收。

## 调整与对应实现

| 用户反馈 | 已完成调整 | 主要文件 |
| --- | --- | --- |
| 发布和编辑确认过多 | 普通记录点击一次自动校验并提交；空标题不再勾选确认；原范围编辑直接保存；已保存草稿扩大范围仍明确确认 | `frontend/src/components/ComposerModal.vue`、`frontend/src/components/PublishPreflight.vue`、`frontend/src/composables/use-publish-preflight.ts` |
| 编辑器负担较重 | 正文放在前面；标题、类型、模板与智能整理按需展开；照片、范围和发布保持可达 | `frontend/src/components/ComposerModal.vue`、`frontend/src/styles/lightweight-experience.css` |
| 协作入口不直观 | 采用“自己先记”“邀请圈友一起写”；保留私密默认与选择圈子后的可见性说明，不自动邀请 | `frontend/src/views/FeedView.vue`、`frontend/src/components/ComposerModal.vue` |
| 个人页首屏偏重 | 手机封面收紧，收藏与草稿提前，次要账号工具折叠，个人记录上移 | `frontend/src/views/ProfileView.vue`、`frontend/src/styles/lightweight-experience.css` |
| 圈子工具入口拥挤 | 保留记录、活动、相册三个主要入口；其他工具分为回忆与陪伴、一起办事、资料与足迹 | `frontend/src/views/CircleView.vue`、`frontend/src/styles/lightweight-experience.css` |
| 提醒干扰日常浏览 | 安全提醒支持临时收起当前批次，新事件重新提示；历史及注册前普通更新不计待处理未读，不伪造已读 | `frontend/src/components/AccountSecurityNotice.vue`、`frontend/src/components/AnnouncementTimeline.vue`、`frontend/src/components/NotificationPreview.vue`、`frontend/src/stores/notice.ts`、`backend/src/main/java/cn/between/announcement/AnnouncementService.java` |
| 搜索条件跨栏目串用 | 首页、收藏、共同回忆分别保存和恢复关键词；首次进入没有保存状态的栏目清空旧条件 | `frontend/src/views/FeedView.vue`、`frontend/src/composables/use-browsing-memory.ts` |
| 操作文案与退出状态 | 使用直接动作；空清单可创建、可添加首项；正常退出显示进行中，失败后才提示重试 | `frontend/src/components/CircleChecklists.vue`、`frontend/src/components/SignedOutScreen.vue` |

设计与接口依据见 [日常记录减负设计与接口约定](EXPERIENCE-LIGHTWEIGHT-20261201.md) 和 [发布前检查](PUBLISH-PREFLIGHT.md)。公告响应增加兼容字段 `requiresAttention`；未新增接口或数据库迁移。

## 实际验证

### 前端

- `node node_modules/vitest/vitest.mjs run`：107 个文件、675 项全部通过，最终记录为北京时间 10:05 的运行。
- `npm run build -- --stage-only`：类型检查、Vite 生产构建及构建资源校验通过。只生成隔离构建，未替换正在使用的网站文件。
- 最终验收构建固定为 `runtime/frontend-builds/2026-12-01T02-05-06.939Z-d6a46717-679a-4062-b28d-98cf10905d25/dist`。
- `frontend/playwright.lightweight.config.ts` 支持 `BETWEEN_LIGHTWEIGHT_DIST` 固定构建，并把实际路径写入报告 metadata；避免并行任务更新 latest 指针后混用其他构建。
- 日志：`runtime/lightweight-experience-20261201/frontend-tests-verified.log`、`frontend-build-verified.log`；构建身份：同目录 `verified-build.json`。

### 后端

- Java `21.0.13`，隔离源码快照与 H2 测试库。
- 1561 项中执行通过 833 项、跳过 728 项，Failures 0、Errors 0，`BUILD SUCCESS`。跳过部分仍需各自要求的运行环境，不能推断为通过。
- 打包成功：`runtime/lightweight-experience-20261201/backend/target/zhijian-api.jar`。
- 对工作区 `backend/src` 与受测快照逐文件做 SHA256 核对：735 个文件均一致。
- 公告集成测试覆盖历史更新、注册时间、正式通知、统一未读计数，以及阅读历史记录不消耗真正通知未读数。
- 日志：`runtime/lightweight-experience-20261201/backend-tests-final.log`、`backend-package.log`。

### 浏览器

- `node node_modules/@playwright/test/cli.js test --config playwright.lightweight.config.ts`，最终通过环境变量固定上述构建。
- Chromium 共 23 项通过；0 失败、0 跳过、0 重试、0 flaky。最终报告时间为北京时间 10:05:30 开始，运行约 67 秒。
- 前端 `127.0.0.1:5197`，后端 `127.0.0.1:18117`；隔离 demo/H2 和本地测试附件目录，未连接开发数据库或发送真实通知。
- 320 / 390 / 430 / 1440px：个人记录位置、收藏草稿入口、工具分组、44px 操作目标、编辑器默认折叠、底部发布栏、横向溢出均通过。
- 一次无标题私密及圈内发布、原范围编辑、范围扩大确认与取消、其他草稿查询失败、身份检查失败重试、冷启动圈子延迟加载均通过。
- 照片触摸排序、桌面拖放、说明及顺序持久化、慢上传中继续修改文字、缩短视口后发布栏可见均通过。
- 收藏与共同回忆关键词分别恢复、安全提醒收起不调用已读接口、新批次重新提示、正常退出仅显示进行中、空清单创建及刷新回读均通过。
- 圈子首页成员角色、归档禁用、权限丢失、分页，以及真实隔离接口下公告、申请、活动与成员导航均通过。
- 视觉人工检查只查看个人页和编辑器两张 390px 截图；其余宽度由 DOM、尺寸、命中和交互断言核对，不声称逐页人工看图。
- 日志：`runtime/lightweight-experience-20261201/browser-run-pinned.log`；结构化报告：同目录 `browser-report.json`；截图及附件：同目录 `browser-results/`。

## 边界与交付状态

- 保留工作区并行界面改动，本记录不把整个未提交 diff 归于本任务。
- 未进行完整 MySQL、iOS / Android 真机、系统软键盘或全部浏览器验收；视口缩短测试不等同于真实手机键盘测试。
- 本轮无远程部署、无 Git commit / push、无真实用户邀请或消息；本机站点未由本任务切换为验收构建。
- 截图和验证日志仅留在本地 `runtime/`，不加入交付源码或提交敏感配置。
