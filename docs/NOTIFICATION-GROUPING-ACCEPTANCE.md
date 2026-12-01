# 通知合并验收记录（2026-11-27）

本功能本地验收通过。通知中心和桌面铃铛按记录、北京时间自然日与互动语义合并朋友回应；展开明细不自动已读，实际打开目标后逐条确认已读。设计和接口见 `docs/NOTIFICATION-GROUPING.md`。

## 最终验证结果

| 检查 | 结果 | 本地证据 |
| --- | --- | --- |
| 前端完整测试 | 95 个文件、614 项通过 | `runtime/notification-grouping-20261127/frontend-all-acceptance.log` |
| 前端合并专项 | 2 个文件、10 项通过 | `runtime/notification-grouping-20261127/frontend-grouping-final.log` |
| 完整类型检查 | `vue-tsc` 检查退出码 0 | `runtime/notification-grouping-20261127/frontend-typecheck-final.log`（成功时为空） |
| 前端生产构建 | Vite 构建通过 | `runtime/notification-grouping-20261127/frontend-build-final.log` |
| 后端完整回归 | 1338 项：707 项执行通过、631 项跳过，失败 0、错误 0 | `runtime/notification-grouping-20261127/backend-final-recompiled.log` |
| 独立 MySQL 合并专项 | 12 项执行通过，无跳过 | `runtime/notification-grouping-20261127/backend-mysql.log` |
| 真实浏览器 | 2 条流程通过，进程退出码 0 | `runtime/notification-grouping-20261127/browser-acceptance.log` |
| 重启后本地 MySQL 浏览器复验 | 下述交互、故障恢复与布局检查通过 | `runtime/notification-grouping-20261127/restart-live-report.json`、`restart-proxy-events.jsonl`、`restart-cleanup.log` |

完整后端回归完成于北京时间 2026-11-27 11:52:58；前端最后一轮完整测试开始于 11:54:08，耗时 42.15 秒。跳过项不计为通过；完整后端回归没有启用 MySQL 测试，表中的 MySQL 结果来自另一次独立执行，仅覆盖通知合并专项。

浏览器验收原始日志含两条 `ok` 记录及最终 `2 passed (15.2m)`。随后执行配置的 `--list` 检查曾覆盖 JSON 汇总，该清单结果已单独保存在 `browser-config-list-report.json`，不作为浏览器执行证据。配置已将清单报告与执行报告分开，当前验收以原始执行日志为准。

## 已核对的行为

- 同一记录当天的评论和共同补充合成一张卡片；人数按用户去重，条数仍保留全部回应。不同日期、记录、接收人和互动语义分开。
- 组列表和明细分别分页；接口先鉴权再分组。跨账号、退圈、双向屏蔽、隐藏或删除内容均有后端覆盖。
- 展开明细不误标已读；逐条打开实际内容后同步组内未读数。已读后新回应到达，再次显示未读；刷新同时同步分类计数。
- 分类先过滤再合并，评论、提及、共同补充之间不串数据；桌面铃铛使用相同合并规则。加载失败保留重试入口。
- 浏览器在 1440、390、320 宽度检查无页面横向溢出；回应明细头像宽高均为 28 像素。

截图自检曾发现明细头像被通用文本样式拉成横条，已在 `frontend/src/components/NotificationGroupItem.vue` 中分离头像和正文容器，并用尺寸断言验证修复。`frontend/src/components/NotificationGroupList.vue` 在刷新成功后同步全局未读统计；相关断言见 `frontend/tests/notification-grouping.spec.ts`。本任务已达到看图上限，修复后采用尺寸和溢出断言复验，没有继续看图。

## 验证副本与并行变更边界

测试使用 `runtime/notification-grouping-20261127/` 下的独立副本、构建产物和专用端口，避免覆盖其他任务的构建或正在使用的服务。本功能核心前后端文件在收尾时已与相应验证副本逐项比较，内容一致。

- 前端最终测试、类型检查、生产构建和浏览器使用 `frontend-verified`，构建目录为 `dist-final`。浏览器后端使用 `backend-verified/target/zhijian-api.jar`；MySQL 专项也使用 `backend-verified`。
- 最终后端完整回归使用 `backend-final`，纳入了当时已落盘的并行变更。没有为通过验收而修改正式业务源码或迁移历史。
- 并行任务随后在 `frontend/src/components/PostDetailModal.vue` 增加了已读重试前重新定位目标的处理。该增量不在上述前端完整测试快照中，已在下述重启后浏览器复验中检查实际交互；完整测试统计仍只对应所列快照，不代表持续变化的整个工作区重新完成了全量回归。
- 早期快照中的成员管理预期、超长测试账号、迁移断言等失败，不能当作最终结果。最终回归中曾剩两项权限矩阵用例失败；当前源码已有修正，但复制保留文件时间，Maven 曾误用旧测试字节码。仅更新验证副本的修改时间、确认重新编译后，完整回归达到上述 0 失败、0 错误。保留早期日志供排查，最终以后缀为 `recompiled` 的完整日志为准。

## 重启后运行环境复验（2026-11-27）

在重启后的实际本地 MySQL 环境继续验收，运行后端为 `runtime/zhijian-api-dev.jar`（18082），本地前端构建入口为 3000，5173 的开发入口也正常。数据库最新成功迁移为 v79；此前检查为 v67，重启后已到 v79，本轮复验未手工修改或修复迁移历史。

浏览器使用本次独立的 `.localhost` 子域和临时代理 53971，隔离与其他本地页面共享的登录 Cookie。代理转发至上述前后端，仅对本次验收请求注入故障，不修改应用配置。注册接口返回限流时，使用仅允许连接本项目本地库的测试夹具建立四个专用账号，再通过实际接口建立独立圈子和记录，没有调整注册限流。

本轮通过的检查：

- 初始同一记录的 4 条回应来自 3 位朋友，合成一组；展开明细不写入已读。打开补充后，仅对应一条已读，其余三条仍未读。
- 长记录的已读保存首次被代理返回 503。页面显示“重试保存已读状态”，点击后重新定位实际评论并保存成功；代理日志记录同一路径先 503、后 200。
- 随后逐条打开另外三条评论，朋友互动、评论分类和组列表计数按 3→2→1→0 同步递减，铃铛总数也逐条减少；其他分类的未读保持独立。
- 评论分类仅展示 3 条评论组成的分组，共同回忆补充分类仅展示 1 条补充。桌面铃铛朋友互动预览使用相同合并结果。
- 320、390、1440 三种视口宽度均无页面横向溢出，四个明细头像尺寸均为 28×28；使用 DOM 尺寸与无障碍树检查，未继续看图。
- 全部已读后再加入一条回应，原记录再次显示未读，显示“3 位朋友、5 条回应”，朋友互动和评论分类均恢复 1 条未读。
- 列表接口注入 503 后，自动读取重试结束仍显示错误和“重试加载回应”。恢复接口后手动重试成功，错误提示消失，原补充列表正常显示。

本轮为实际运行环境的浏览器操作与 API 核对，结构化报告属于人工驱动复验记录，不替代上述自动化测试原始日志，也不增加完整测试的通过数量。没有重新执行整个工作区的全量构建和后端回归。

## 复现入口

常规运行使用已构建的 `backend/target/zhijian-api.jar` 和 `frontend/dist`。从工作区根目录执行：

```powershell
Remove-Item Env:BETWEEN_NOTIFICATION_GROUPING_SNAPSHOT -ErrorAction SilentlyContinue
$env:BETWEEN_API_URL='http://127.0.0.1:18971'
node frontend/node_modules/@playwright/test/cli.js test --config=frontend/playwright.notification-grouping.config.ts
```

复用本机保留的验收快照时，在运行相同命令前设置 `$env:BETWEEN_NOTIFICATION_GROUPING_SNAPSHOT='1'`。也可用 `BETWEEN_NOTIFICATION_GROUPING_JAR` 指定独立后端 JAR；已有自行管理的隔离服务时，设置 `BETWEEN_NOTIFICATION_GROUPING_EXTERNAL='1'`，配置不再启动服务。后两种模式仍使用固定的前端端口 52971 和后端端口 18971。上述环境开关仅影响当前进程及其子进程，验收完成后按需移除。

## 环境清理

上述隔离快照验收的一次性 MySQL 容器及临时凭据文件已清理，前端 52971、后端 18971 临时服务已停止，浏览器验收进程退出码为 0；该隔离验收未升级或清空开发主库。

重启后复验的 4 个专用账号、1 个圈子、2 条记录及关联回应已在开启外键约束的事务中清理。清理前校验账号、圈子、记录身份和关联范围，清理后另次连接扫描关联列，残留为 0；最新迁移仍为 v79。临时浏览器页面已关闭，会话文件已删除，53971 代理已停止；原有 5173、3000 和 18082 服务入口最终均返回 200。

未部署远程服务，未修改生产配置。日志、截图、复验报告和构建产物均保留在已被 Git 忽略的 `runtime/` 下，不纳入提交；临时会话凭据不保留。
