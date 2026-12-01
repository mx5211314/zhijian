# 全站视觉精修补充验收记录

日期：2026-11-30（Asia/Shanghai）。

当前结论：全路由视觉与响应式专项验收通过，已更新本地预览；随后三项后端阻塞已修复，后端完整套件执行的 832 项全部通过，727 项按 MySQL 环境条件跳过；另有 53 项相关 MySQL 测试全部通过。修复已于 19:20 应用到本地 18082 后端，18082 和 3000 API 代理就绪检查通过。修复和证据见 `docs/VALIDATION-BACKEND-BLOCKERS-20261130.md`。视觉自动化检查不等于每个功能的完整业务验收，也不代表远程网站已更新。

## 实际改动

| 文件 | 内容 |
| --- | --- |
| `docs/UI-COMPREHENSIVE-REDESIGN-20261130.md` | 设计、范围、响应式约束和最终验收结论 |
| `frontend/src/styles/visual-refinement.css` | 全局纸色、森林绿、表面和层级；系统字号、高对比焦点、手机圈子卡片及管理菜单补正 |
| `frontend/src/styles/interaction-polish.css` | 前序同任务的品牌、通知、日期、焦点和控件细节整理 |
| `frontend/src/main.ts` | 同任务已有的样式接入及启动等待、失败提示；保留共享工作区当前实现 |
| `frontend/playwright.visual-refinement.config.ts` | 固定生产构建、独立端口和当前源码后端快照的专项配置 |
| `frontend/tests/visual-refinement.spec.ts` | 路由清单映射、有效详情、页签、菜单、卡片、慢筛选、无效链接和强制配色验收 |

本轮补充修正只落在独立样式、专项测试与文档中。既有其他专项测试没有被修改；没有因视觉调整更改接口或成员权限。

## 环境与构建对应关系

- 浏览器：独立 Chromium，专项配置使用本机 Chrome 可执行文件；没有使用 Computer Use。
- 前端预览：`http://127.0.0.1:5188`，固定静态生产构建。
- 隔离后端：`http://127.0.0.1:18105`，`demo` profile、全新随机 H2 内存库、关闭邮件与调度；测试过程只在该内存库创建详情数据。
- 后端快照：`runtime/ui-comprehensive-refinement/backend-current-20261130/`，`src` 与工作区 `backend/src` 逐文件 SHA-256 比对差异为 0。
- 验收构建：`runtime/frontend-builds/2026-11-30T10-35-17.340Z-24641810-2299-4b0b-9be7-4484bd37a371/dist/`。
- 构建入口 SHA-256：`862845dcba6a50e171b71b81dce74ca09c8e5526b72178cbe483246d4e5dbd8d`。
- 当前源码中的有效邀请、分享、关系档案、协作、征集、小游戏、私信和帮助详情均使用隔离数据打开。没有使用无效 ID 代替详情页验收。

## 通过项目

| 检查 | 实际结果 |
| --- | --- |
| TypeScript 严格检查 | 通过 |
| 前端单元测试 | 107 个文件、673 项通过 |
| 隔离生产构建 | 通过，不依赖替换正在使用的构建目录进行测试 |
| 浏览器专项整组回归 | 22 项通过，失败 0、跳过 0、不稳定项 0 |
| 路由覆盖 | 49 个路由模式、53 个有效页面状态，与 `router.ts` 精确对照 |
| 页面尺寸 | 320、390、430、1440px，共 212 组页面记录 |
| 圈内页签 | 12 个页签 × 4 种宽度，共 48 组记录 |
| 路由问题记录 | 0；有效页面无脚本异常、异常接口响应及非预期错误状态 |
| 相关后端集成测试 | 7 个类、63 项通过，无失败或跳过 |
| 本地构建一致性 | 243 个构建文件 SHA-256 一致 |
| 本地 3000 预览 | 入口、20 个入口引用资源、worker 与验收构建一致 |
| 本地后端与 API 代理 | 18082 与 3000 就绪接口均为 200 |

页面检查涵盖正文标题、全局横向溢出、非预期元素越界和正常错误状态。相册、时间轴等有明确内部横向滚动的区域按其实际容器验收，折叠菜单中未展开的内容不算可见越界。

交互覆盖键盘跳到正文、弹窗和嵌套弹窗焦点恢复、通知与导航、收藏夹表单、圈子排序、公告续页、长名称卡片与人数统计、慢筛选保留旧内容、管理菜单滚动后点击命中、无效邀请与分享、图片替代文字及主要页面 axe 扫描。显示偏好覆盖大字、高对比度、系统 200% 字号、减少动态和系统强制配色。

照片筛选后出现“当前生效”条件说明行属于正常布局变化。专项用例按说明行实测增高核对位置变化，同时要求滚动位置保持、请求等待与结果返回没有额外位移；没有删除说明行来满足固定坐标断言。

## 完整后端测试阻塞（历史，已修复）

以下保留视觉验收时的失败记录。2026-11-30 后续已修复迁移测试基线与胶囊导出的 UTC 比较，相关回归、完整后端和 53 项 MySQL 验证通过；此处不再代表当前阻塞状态。

完整测试首次报告：1555 项，失败 2、错误 2、跳过 726，构建失败。跳过项未被计为通过。隔离复制目录最初缺少 `../docs/schema-dictionary.json`，补齐后对相关 3 个测试类复测，共 19 项，失败 2、错误 1、跳过 2。

| 测试 | 复测结果与影响 |
| --- | --- |
| `HelpCenterMigrationTest.upgradePreservesOldFeedbackMessagesAndAnnouncements` | 数量断言预期 1、实际 2；帮助迁移验收未通过 |
| `SchemaCommentsMigrationTest.h2UpgradeAddsAdvancedSecurityCommentsWithoutChangingSchemaOrRows` | `No migration with a target version 100 could be found.`；当前存在 V101，测试指定的 V100 目标不存在 |
| `PreservationIntegrationTest.exportCannotUnsealPhotosOrBypassDepartureAndBlocking` | 归档结果包含断言要求排除的未开启胶囊正文；导出权限边界验收未通过，不能称为安全验收通过 |

视觉验收阶段未调整上述实现。后续修复保留数据与权限断言，完成完整套件验证，详见后端阻塞修复记录；旧失败日志保留用于复现对照。

## 本地预览更新

2026-11-30 18:53（Asia/Shanghai）将已验收构建复制到现有 `frontend/dist`。更新前校验本地入口仍为前序本任务发布版本，备份入口、worker 和版本文件，保留旧哈希资源，并在发布后逐项比对 243 个构建文件。版本元数据单独生成，不据此改变已验收业务资源。

备份目录：`runtime/ui-comprehensive-refinement/before-full-route-publication-2026-11-30T10-53-40.282Z/`。

2026-11-30 18:54 检查本地 3000 的实际 HTTP 响应，入口、20 个入口资源和 worker 均与验收构建 SHA-256 一致。当前 18082 开发后端及 3000 代理的就绪响应均为 200；没有在开发数据库进行写入或将就绪响应当作完整业务验收。

## 复现命令

在 `frontend/` 执行：

```powershell
npm run typecheck
npm test
npm run build -- --stage-only
$env:BETWEEN_VISUAL_REFINEMENT_DIST = (Resolve-Path '../runtime/frontend-builds/2026-11-30T10-35-17.340Z-24641810-2299-4b0b-9be7-4484bd37a371/dist').Path
npm exec playwright test -- --config playwright.visual-refinement.config.ts
```

专项配置默认使用 `runtime/frontend-build-latest.json`，复验本报告时应如上固定已验收构建，避免并行任务更新该指针。后端快照 JAR 必须存在，18105 和 5188 必须空闲。新建隔离后端时同时复制数据字典到快照的 `../docs/schema-dictionary.json`，避免目录缺失造成无关错误。

相关后端测试在上述隔离后端目录执行：

```powershell
mvn -B "-Dtest=ApiIntegrationTest,CircleManagementIntegrationTest,NotificationCategoriesIntegrationTest,HomepagePreferencesIntegrationTest,RuntimeReadinessIntegrationTest,CommunitySafetyIntegrationTest,ProfileIntegrationTest" test
```

## 证据与边界

证据根目录：`runtime/ui-comprehensive-refinement/`。运行产物与日志处于忽略目录，不应提交。

- 前端：`full-route-typecheck.log`、`full-route-unit.log`、`full-route-build.log`。
- 浏览器：`full-route-browser.log`、`full-route-report.json`、`full-route-results/`；JSON 附件含 `route-measurements.json`、`route-findings.json` 和 `circle-tab-measurements.json`。
- 后端：`full-backend-tests.log`、`backend-recheck.log`、`backend-ui-relevant.log` 及快照 `target/surefire-reports/`。
- 本地更新：`full-route-publication.json`、`full-route-preview-verification.json` 和上述备份目录。

本轮没有执行 MySQL 历史数据库升级、实体手机、Safari/Firefox、远程 HTTPS 或完整业务 E2E。先前控件专项的截图检查沿用其记录，本轮以 DOM 几何、样式、焦点和交互验证补齐路由范围，没有追加人工看图。不据本报告推断其他并行功能的完成状态。
