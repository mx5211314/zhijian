# 内容查找与提及调整验收 · 2026-12-01

## 结论

本轮筛选、参与状态迁移、提及样式及配套阅读/活动回归已完成。固定生产构建的 25 项浏览器测试全部通过，零失败、零跳过、零重试；前端 110 个测试文件、691 项单元测试通过，类型检查和生产构建通过。

任务日期按客户端 Asia/Shanghai 的 2026-12-01 记录。执行环境时钟生成的日志、构建目录包含 2026-12-02，仅作为原始产物标识保留。

## 实现范围

- `frontend/src/components/ContentSearchFilters.vue`：当前条件逐项清除、最近搜索选中态、日期独立清除和快捷复选项。清除圈子标签保留作者；主动切换圈子仍重置作者。
- `frontend/src/views/FeedView.vue`、`frontend/src/views/CircleView.vue`：参与条件映射既有 `sort=participated`，旧参与排序状态迁移为筛选；关闭后恢复普通排序；空结果返回只移除参与条件。
- `frontend/src/lib/record-sorting.ts`、`frontend/src/types.ts`：普通排序与参与筛选状态分离。共同回忆专页不生成不可清除的固定类型标签，收藏页不展示参与条件。
- `frontend/src/styles/content-organization.css` 等现有样式：条件标签、日期按钮、窄屏参与选项和提及标签布局。保留共享工作区的选择菜单及其他界面改动。
- `frontend/tests/content-discovery.spec.ts`、`frontend/tests/record-sorting.spec.ts`、`frontend/tests/search-experience.spec.ts`：补充迁移、触摸、保留其他条件等断言。搜索防抖测试先暂停虚拟时钟再推进，避免 349ms 断言被真实运行耗时推过 350ms 阈值；不改变产品防抖时间。

## 验证结果

| 检查 | 结果及边界 |
| --- | --- |
| 前端完整单元测试 | 110 个文件、691 项通过 |
| 类型检查 | `npm run typecheck` 通过；最终生产构建再次执行 `vue-tsc -b` 通过 |
| 生产构建 | `npm run build -- --stage-only` 通过，固定暂存产物，未替换本机网站 |
| Chromium 浏览器回归 | 25 项通过，零跳过、零失败、零重试，耗时约 55.7 秒 |
| 响应式 | 320 / 390 / 430 / 1440px：无横向溢出；日期浮层及其内部控件不越界；单项清除和日期清除触控区域至少 44px |
| 参与筛选 | 实际请求映射、组合条件、刷新恢复、首页与圈子旧状态迁移、普通排序恢复、空结果只清参与条件通过 |
| 搜索与提及 | 中文组词和 350ms 防抖、安全高亮、最近词持久化与账号隔离通过；提及计算样式及 320px 大字布局通过 |
| 触摸与可访问性 | 320px Chromium 移动触摸上下文完成日期选择/清除及参与开关；390px 筛选页 axe WCAG 2 A/AA 自动扫描零违规，不等同完整无障碍审计 |
| 后端 Java 21 | 独立目录全量测试及打包成功：总计 1561 项，其中 833 项通过、728 项跳过，零失败、零错误；跳过项不计为通过 |

浏览器共覆盖内容查找 8 项、阅读与活动 11 项、排序 3 项、搜索体验 3 项；详情见同目录阅读与活动验收记录。看图自检仅使用两张图片：390px 筛选页及活动详情；其他宽度和大字场景采用 DOM、布局、交互及计算样式断言。

## 固定产物与证据

- 配置：`frontend/playwright.content-discovery.config.ts`，单 worker、零重试，预览端口 5203、后端端口 18123。
- 前端：`runtime/frontend-builds/2026-12-02T01-24-53.343Z-9bf0e526-9387-4cfa-bea8-77d3db96e745/dist`。
- 前端 `index.html` SHA-256：`bf8cd4a7746900074d09f8362d97dbdd160867dac013527a959307679e00466f`。
- 后端：`runtime/content-discovery-20261201/backend/target/zhijian-api.jar`；SHA-256：`736c461ecd7bf16e85b28f3e06caafdbb7c2a449e61a72186b191081db360471`。
- 原始结果：`runtime/content-discovery-20261201/` 下的 `browser-report.json`、`browser-run-final.log`、`frontend-unit-final.log`、`frontend-typecheck-final.log`、`frontend-build-final.log`、`backend-package-verified.log`。
- 指纹清单：同目录 `verification-manifest.json` 与 `frontend-source-before-final-build.json`。核对时本轮涉及的 19 个前端文件与构建前指纹一致；后端当前 `src` 下 735 个文件与通过测试并打包的隔离副本逐字节一致。

## 验证边界

浏览器使用固定生产构建、独立 H2 内存库及本机测试附件，邮件发送关闭。没有用生产数据库或真实圈友数据，也没有执行 MySQL 专项或真机验收。

共享工作区持续有其他任务编辑。重新构建已纳入当时的 `CircleFiles.vue` 更新；随后检测到范围外 `frontend/src/components/PhotoPeople.vue` 有并行变化，已保留，未将该后续修改纳入本轮固定构建验收。本记录不代表整个工作区后续所有改动均已验证。

本轮未修改 API、数据库或成员权限规则。未切换本机网站、远程部署、提交或推送；测试日志和产物留在已忽略的 `runtime/`。
