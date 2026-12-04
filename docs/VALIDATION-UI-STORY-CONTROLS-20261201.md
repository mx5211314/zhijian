# 记录详情与照片控件验收（2026-12-01）

## 结果与范围

八项调整已落实。前端 109 个单元测试文件、688 项测试通过；类型检查及隔离生产构建通过；最终合并浏览器回归 11 项全部通过，无跳过、重试或不稳定结果。Java 21 后端隔离快照执行 1561 项测试，833 项通过、728 项跳过，零失败、零错误，打包成功。

共享工作区已有其他并行改动。本轮仅修改记录详情、照片整理及对应测试，不将整个工作区差异归为本轮成果；API、数据库和权限规则未因本轮调整改变。

## 实现位置

| 项目 | 文件 | 实现 |
| --- | --- | --- |
| 主记录阅读与头部 | `frontend/src/components/PostDetailModal.vue` | 详情正文直接完整展示；移除可见的正文标题和独立修改信息行；历史、最近修改和置顶收进更多操作。 |
| 正文与评论字号 | `frontend/src/styles/post-detail.css` | 主记录、补充正文 16px，评论 15px；大字模式至少 18px。修正全局样式覆盖导致正文退回 14px 的优先级问题。 |
| 评论、补充管理入口 | `frontend/src/components/StoryMoreMenu.vue`、`frontend/src/components/PostDetailModal.vue` | 举报、屏蔽、编辑、删除收入带文字的更多入口；回复直接可见；保留权限和确认流程，支持键盘、Escape、点击外部和操作后关闭。 |
| 照片整理 | `frontend/src/components/PhotoOrganizer.vue` | 默认保留图片、序号和移除；排序控件、说明输入按需展开。保留鼠标拖放、触摸拖动、按钮移动和短时间恢复，说明始终绑定原照片。 |
| 照片阅读 | `frontend/src/components/StoryPhoto.vue`、`frontend/src/components/PostDetailModal.vue` | 主记录及补充照片使用 figure/figcaption；说明紧贴缩略图，默认两行，长说明可展开，大图保留全文。 |
| 回复与输入模式 | `frontend/src/components/PostDetailModal.vue`、`frontend/src/styles/post-detail.css` | 保留回复姓名，原评论限制两行摘要，取消按钮 44×44px；输入框上方持续显示评论／回忆补充及归属说明，切换保留文字并清理原回复对象。 |

设计与接口说明：`docs/UI-STORY-CONTROLS-20261201.md`。

## 验证证据

- `npm test -- --maxWorkers=2`：109 个文件、688 项通过。日志：`runtime/story-controls-20261201/frontend-unit-final.log`。新增排序模式的单测覆盖禁用、对象切换及照片说明绑定。
- `npm run typecheck`：最终通过。日志：`runtime/story-controls-20261201/typecheck-final.log`。修正并行新增的 `CoverPositionPreview.test.ts` 测试夹具缺少更新回调的类型错误，未修改封面功能实现。
- `npm run build -- --stage-only`：类型构建、生产构建和资产校验通过。受测产物：`runtime/frontend-builds/2026-12-01T03-14-21.711Z-f0450b23-a259-40aa-8f8b-4380610cf93a/dist`；日志：`runtime/story-controls-20261201/frontend-build-final.log`。
- Java 21.0.13 隔离快照执行 `mvnw.cmd -B package`：1561 项，833 项通过、728 项跳过，无失败或错误。首次隔离目录缺少测试依赖的仓库数据字典；复制 `docs/schema-dictionary.json` 后完整重跑通过。日志：`runtime/story-controls-20261201/backend-test-final.log`。
- 后端源码与受测快照比较无差异，记录于 `runtime/story-controls-20261201/source-comparison.json`；比较时间为 2026-12-01 11:16:38（Asia/Shanghai）。
- `git diff --check`：本轮涉及的受跟踪文件通过，仅有 Git 的 LF/CRLF 提示。

验证 JAR：`runtime/story-controls-20261201/backend/target/zhijian-api.jar`。SHA256：`736C461ECD7BF16E85B28F3E06CAAFDBB7C2A449E61A72186B191081DB360471`。

## 浏览器回归

使用独立 H2 内存库、测试账号和验证端口：前端 5214、后端 18134；不复用开发服务，不连接开发数据库。运行隔离构建产物，而非开发服务器。配置：`frontend/playwright.story-controls.config.ts`；用 `BETWEEN_STORY_CONTROLS_REGRESSION=1` 启用相关旧用例。

最终报告：`runtime/story-controls-20261201/browser-regression-report.json`；日志：`runtime/story-controls-20261201/browser-combined-final.log`。11 项覆盖：

1. 主记录完整阅读；评论、补充保持长文折叠；四档字号、两行回复摘要及大字模式。
2. 日常头部精简；更多入口键盘打开、Escape 返回焦点、点击外部关闭；修改历史仍可读取。
3. 评论和补充真实编辑；删除确认可取消。
4. 评论／回忆补充状态持续显示；切换保留文字，提交归属正确。
5. 照片默认控件精简；四档排序按钮、鼠标拖放、实际触摸事件、说明编辑、移除恢复；补充发布后图下注释与大图一致。
6. 圈友内容不出现编辑权限，举报和屏蔽从更多进入；确认取消保留内容。
7. 主记录图下注释、关闭重开阅读位置与归档只读。
8. 补充删除撤销后恢复原内容，其他补充保留。
9. 手机移除最后一张本机照片后恢复原图与说明，并实际保存。
10. 长故事关闭重开恢复内部滚动位置，退出登录清理阅读记忆。
11. 手机离线照片说明、排序、本机草稿恢复、联网发布、大图说明及清空说明持久化。

320 / 390 / 430 / 1440px 实测主记录和补充均为 16px、评论 15px；回复摘要高度 40px、行高 19.8px，取消回复按钮 44×44px，详情无横向溢出。相关尺寸附在报告的“阅读与回复尺寸”附件中。大字模式断言通过。详情 WCAG 2 A/AA 的 axe 检查通过。

本任务已查看两张图片：手机照片说明和桌面完整正文；其余使用 DOM、尺寸、焦点及真实交互验证。旧用例中依赖展开正文、直接显示管理按钮和重复发布确认的步骤，已按当前界面调整；阅读位置测试等待初始恢复完成后再滚动。最终通过结果不包含先前失败轮次。

## 交付状态与边界

本轮前端产物仅完成隔离构建和验证，未替换本地网站；未远程部署、提交或推送。验证服务由 Playwright 管理，结束后关闭。728 项跳过不算通过；未执行完整浏览器套件、独立 MySQL 验收或真实手机设备验收。
