# 通知定位验收记录

日期：2026-11-27，时间采用北京时间。设计与接口约定见 [通知定位](NOTIFICATION-NAVIGATION.md)。

## 完成的行为

- 通知中心与桌面铃铛共用通知地址解析流程，保留分类、筛选、已加载分页和背景滚动位置。
- 评论、嵌套回复自动展开、定位和高亮，目标长文自动展开；正文提及、共同补充与旧通知使用对应锚点。
- 只有目标在前台页面的详情滚动区实际可见，才提交这一条通知的已读状态。列表、通知解析和详情读取不写已读。
- 提前关闭、后台等待、迟到响应、加载失败和目标失效均不误写已读。保存失败保留内容与未读状态，重试先重新显示目标，再确认可见。
- 关闭、Escape、浏览器返回与前进共用历史导航；直接访问通知地址后关闭仍回到同一分类。
- 解析和已读提交继续检查通知归属、圈子成员资格、删除和审核状态、双向屏蔽；无需新增数据库迁移。

## 改动位置

| 位置 | 用途 |
| --- | --- |
| `frontend/src/components/NotificationDestination.vue`、`frontend/src/lib/notification-navigation.ts`、`frontend/src/router.ts` | 通知解析、请求取消、历史导航和实际可见性确认 |
| `frontend/src/components/PostDetailModal.vue`、`frontend/src/components/DetailText.vue` | 目标展开、高亮、定位、保存已读和失败重试 |
| `frontend/src/components/NotificationPreview.vue`、`frontend/src/components/NotificationGroupList.vue`、`frontend/src/components/NotificationGroupItem.vue`、`frontend/src/components/NotificationCategoryRead.vue` | 入口统一、逐条状态同步和互动类别已读文案 |
| `frontend/src/stores/space.ts`、`frontend/src/stores/notification-groups.ts`、`frontend/src/views/NotificationsView.vue` | 保留列表分页、展开状态和当前分类 |
| `backend/src/main/java/cn/between/notification/NotificationController.java`、`backend/src/main/java/cn/between/persistence/NotificationEntryMapper.java` | 提供无已读副作用的本人可见通知解析 |
| `backend/src/main/java/cn/between/content/PostService.java` | 详情读取不再顺带确认通知已读 |
| `backend/src/main/java/cn/between/content/DraftService.java`、`backend/src/test/java/cn/between/DraftAutosaveIntegrationTest.java` | 修复创建响应与数据库时间精度差异，并补一致性断言 |
| `backend/src/test/java/cn/between/NotificationNavigationIntegrationTest.java`、`frontend/src/lib/notification-navigation.test.ts`、`frontend/tests/notification-navigation.spec.ts` | 权限、导航、可见性与浏览器回归 |

## 最终结果

验证根目录为 `runtime/notification-navigation-20261127/`，下表日志均相对此目录。

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 集成前端类型检查 | `vue-tsc --noEmit` 退出码 0 | `frontend-integrated-typecheck.log` |
| 集成前端生产构建 | Vite 构建通过，25.35 秒 | `frontend-integrated-build.log`、`frontend-integrated-dist/` |
| 集成前端全量 Vitest | 96 个文件、612 项全部通过 | `frontend-integrated-unit-final.log`，11:55:32 开始 |
| 后端全量 | 1338 项，707 项实际执行通过，631 项跳过，0 失败、0 错误，`BUILD SUCCESS` | `backend-fixed-all.log`，11:53:26 结束；`backend-final/target/surefire-reports/` |
| 生产前端浏览器专项 | 6 项通过，0 失败、0 跳过、0 不稳定、0 全局错误 | `browser-production-final.log`、`browser-production-report.json`，11:53:33 开始 |
| 修改文件空白检查 | `git diff --check` 通过 | 本轮终端检查 |

后端全量包含通知定位 7 项、个人资料和通知权限 3 项、草稿自动保存 4 项、记录排序 9 项、活动与纪念日 15 项，均实际执行通过。631 项条件跳过不计为通过；本轮没有执行真实 MySQL 专项验收。

## 浏览器场景

1. 嵌套回复精确展开、长文展开、绘制后逐条已读，返回与前进保留分类。
2. 通知解析和详情加载失败保留未读，重试成功后才写入。
3. 加载时提前关闭、关闭后的迟到响应不写已读，前进可以重新打开。
4. 失效评论仍显示可读记录并保留未读，已读保存失败可重新定位目标后重试。
5. 多页列表返回保留已加载通知、请求次数和滚动位置，直接访问后关闭保留分类。
6. 桌面铃铛从首页定位目标，窄屏入口保留分类且无横向溢出。

前台/后台与两帧绘制条件另由 `notification-navigation.test.ts` 覆盖。分页用例通过滚动到首屏末尾触发现有自动续页，避免按钮自动加载后被移除与测试点击竞争。

## 源码与运行范围

- 前端固定副本为 `frontend-verified/`，生产产物为 `frontend-integrated-dist/`。最新通知列表改动纳入生产构建后，重新执行了类型检查、生产构建、全量单元测试和 6 组浏览器专项。
- 后端全量使用 `backend-final/`。首次全量发现草稿时间精度差异后，同步对应服务和测试，再次执行全量并通过。创建接口改为返回数据库实际保存的时间。
- 浏览器使用独立 `backend-verified/target/zhijian-api.jar` 和随机命名的 H2 内存库。JAR 的 SHA-256 为 `ABBF85D23B49663E8AD93AAD44AFC97AD1A3A6717B91F3AB3FF170B903518DF7`；该产物与后端全量副本分别记录。
- 完成时核对了通知解析、详情、导航、通知列表、状态管理与草稿精度修复涉及的关键源文件，均与相应验证副本一致；该核对不证明其他并行修改已全部通过验收。
- 浏览器使用端口 5207、18107 与隔离上传目录，临时服务均已停止，端口不再监听。日志、产物和上传内容保留在 Git 忽略的 `runtime/` 内。
- 本轮未部署远程服务，未修改生产配置，未向主数据库执行迁移。

## 复跑

项目根目录中运行后端固定副本：

```powershell
$env:JAVA_HOME = Join-Path $env:USERPROFILE '.jdks/jdk-21.0.13+9'
$env:Path = $env:JAVA_HOME + '/bin;' + $env:Path
./backend/mvnw.cmd -o -B -f ./runtime/notification-navigation-20261127/backend-final/pom.xml test
```

在 `runtime/notification-navigation-20261127/frontend-verified/` 目录运行：

```powershell
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit
node node_modules/vitest/vitest.mjs run --maxWorkers=2
node node_modules/vite/bin/vite.js build --outDir ../frontend-integrated-dist
```

复跑生产浏览器验收，在项目根目录的终端启动隔离后端：

```powershell
node scripts/run-notification-navigation-e2e.mjs
```

在前端副本目录的另一个终端启动生产预览：

```powershell
$env:BETWEEN_API_URL = 'http://127.0.0.1:18107'
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5207 --outDir ../frontend-integrated-dist
```

确认服务就绪后，在项目 `frontend/` 目录执行：

```powershell
$env:BETWEEN_NOTIFICATION_NAVIGATION_EXTERNAL = '1'
node node_modules/@playwright/test/cli.js test --config playwright.notification-navigation.config.ts
```

复跑完成后停止两项临时服务。启动脚本过滤真实数据库、邮件和站长相关环境变量，采用隔离 H2 配置。

## 2026-11-27 重启后运行服务复验

复验时间：13:25—13:35（北京时间）。本节对应用户重启后的当前运行服务，与上方隔离 H2 副本验收分开记录。

- 本地开发前端 5173、后端 18082、生产静态入口 3000 和域名入口均正常响应；本地及域名的数据库就绪检查均为 200。后端启动日志确认当前使用 MySQL。
- 浏览器实际使用当前生产静态入口 3000，经现有代理访问当前 18082/MySQL。域名与本地生产入口的 HTML SHA-256 和 `build-version.json` 一致。
- 使用 Playwright Chrome 独立无痕上下文逐项执行，无需连接、复用或修改用户现有浏览器会话。
- 首轮 6 组：5 组通过、1 组失败，0 跳过、0 不稳定。通过项为嵌套回复定位与逐条已读、解析和详情失败重试、提前关闭与迟到响应不误读、失效目标与已读保存失败重试、桌面铃铛与窄屏入口。
- 未通过项为“多页通知返回保留分页和滚动，直接访问通知地址后关闭仍回到同一分类”：返回后的 `scrollY` 相对点击前采样值最终偏差 71px，要求小于 3px；定向诊断复跑再次失败。由于该断言提前失败，本轮不能据此宣称该用例后续的列表、请求次数与直接访问断言通过。
- 诊断日志中点击前采样为 4369，详情锁定背景时记录为 4498，返回初始也为 4498；页面高度发生变化。业务滚动恢复与测试采样时机仍需进一步区分，当前不作根因结论、不计为通过。
- 仅验证与记录结果，未修改业务源码、重新部署或重启现有服务；没有重跑前后端全量单元测试。
- 本轮与诊断共新建 7 条临时记录，均已通过现有删除及回收站接口清理，重新读取全部为 404；相关通知和回收站残留均为 0。运行中的服务保持开启。

证据目录为 `runtime/notification-navigation-restart-20261127-1795757114318/`：`first-report.json`、`first-browser.log` 记录首轮结果，`report.json`、`diagnostic-browser.log` 记录定向复跑，`gateway.json` 记录域名版本比对，`verification-summary.json` 记录最终状态与清理核对。
