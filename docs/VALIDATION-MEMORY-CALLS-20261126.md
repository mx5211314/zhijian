# 回忆征集验收记录（2026-11-26）

## 结论与范围

回忆征集已接入主目录。主目录 Java 21 后端打包及 50 项兼容测试通过，当前主目录两条 Playwright 征集流程通过。固定验证副本中的征集 H2 / 真实 MySQL 各 21 项测试通过，前端类型检查及 Vite 构建通过。

共享主目录仍有其他模块并行写入。最后一次主目录前端类型检查被心情日记模块的类型错误阻断，未执行后续整站构建。因此本记录不代表整站所有模块构建、验收或发布通过。

## 实现与收尾

- 后端：`backend/src/main/java/cn/between/memorycall/` 实现创建、分页、投稿修订、提前结束、审阅和事务揭晓。密封正文及照片均校验圈子成员与访问策略；揭晓后每位作者保留独立共同补充。
- 图片：媒体行锁和 `ck_media_memory_exclusive` 阻止投稿图片与其他用途复用；绑定失败时正文与版本一起回滚。
- 前端：`frontend/src/views/MemoryCallsView.vue` 和 `frontend/src/lib/memory-calls.ts` 实现征集、投稿、入选预览及确认揭晓，入口位于圈子页的“圈子工具 → 回忆征集”。
- `backend/src/test/java/cn/between/MemoryCallIntegrationTest.java` 的约束断言兼容 H2 / MySQL 不同异常包装，同时核对约束名和失败后图片未绑定胶囊。
- `frontend/tests/memory-calls.spec.ts` 已适配当前菜单，先展开“圈子工具”，再点击“回忆征集”。主目录首次超时源于旧入口名称，更新定位后两条流程通过。
- 两套新增协作迁移从重号的 `V52__collaborative_writing.sql` 改为 `V63__collaborative_writing.sql`，SQL 内容不变。主目录后端验收时两套迁移无重号，物品借还并行迁移已为 V65。

设计和接口见 `docs/design/回忆征集与主题接力.md`。

## 实际执行结果

| 范围 | 结果 | 证据，均在 `runtime/memory-calls-20261126/` 下 |
| --- | --- | --- |
| 固定副本：征集 H2 / MySQL 8.4 | 各 21 项通过，均无失败、错误或跳过 | `validation/snapshot-final-databases.log` |
| 固定副本：兼容回归 | 征集 21、个人封面 5、回收站 12、时间胶囊 12，共 50 项通过 | `validation/snapshot-compatibility.log` |
| 固定副本：前端 | 类型检查、Vite 构建和两条征集浏览器流程通过 | `validation/snapshot-build.log`、`validation/snapshot-browser.log` |
| 主目录源码：后端 | 打包成功，50 项兼容测试通过；H2 成功执行 46 份迁移至 V65 | `main-final-backend.log` |
| 主目录：前端单元测试 | 当次 58 个文件、351 项测试通过 | `main-final-vitest.log` |
| 主目录：征集浏览器 | 两条流程通过，使用主目录已验收 JAR 和当前前端源码 | `main-final-browser.log` |
| 主目录：整站前端 | 类型检查失败，后续整站构建未执行 | `main-final-frontend.log` |

各行存在重复执行的测试，不能直接相加作为独立用例总数。MySQL 结果对应固定副本，不代表后来新增的全部主目录迁移均已通过 MySQL 验证。

浏览器覆盖当前工具菜单入口、密封文字及照片保存与刷新、发起人截止前不可见和截止后审阅、第三账号揭晓前不可读照片和揭晓后可读、入选预览确认、共同补充作者与图片归属、即时模式编辑与共享、窄屏和 axe 自动可访问性检查。自动检查不能替代完整人工验收。

## 整站构建限制

最后一次主目录类型检查报告：

- `MoodJournalView.vue` 中 `monthDate`、`DatePicker`、`minDate` 未使用。
- `api.circleMoodJournals` 声明返回单个 `CircleMoodJournal`，页面按数组接收。
- 心情日历模板的联合类型未收窄，读取 `authorName` / `id` 导致报错。

上述属于其他并行模块，本轮保留其业务代码，不能据本次征集验收宣称整站具备发布条件。

## 隔离、复现与清理

固定副本位于 `runtime/memory-calls-20261126/validation/`。主目录后端通过临时 POM 直接读取主目录源码和资源，输出到 `runtime/memory-calls-20261126/main-verification/target/`，没有覆盖其他任务的后端产物。

主目录浏览器配置为 `runtime/memory-calls-20261126/playwright.main.config.mjs`，使用独立 H2 内存数据库及 API 18157 / 前端 5187。在 `frontend/` 下执行：

```powershell
npm.cmd exec -- playwright test --config ../runtime/memory-calls-20261126/playwright.main.config.mjs
```

征集相关源码与固定副本的 SHA-256 核对见 `runtime/memory-calls-20261126/verified-source-hashes.json`。最后适配主目录菜单的浏览器测试另行标记，不减少原有业务断言。

真实 MySQL 使用本任务专用、无挂载的临时容器，完成后已核对名称、任务标签和挂载并清理容器及随机凭据文件。清理状态见 `runtime/memory-calls-20261126/mysql-ephemeral-state.json`。复跑 MySQL 需新建独立测试实例，不能复用已删除的凭据。

本轮未部署远程服务，未升级主业务数据库，未重启主目录预览服务。运行日志、凭据、上传目录与构建产物均不应提交。
