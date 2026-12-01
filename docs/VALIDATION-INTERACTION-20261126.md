# 信息层级调整交付与验证 · 2026-11-26

## 结论与范围

本轮完成日常首页、圈子、个人页、记录卡片与站点导航的信息层级调整，并补齐桌面右栏、简洁首页与作者筛选收起后的衔接。续验的固定候选构建共通过 44 项浏览器回归；18:50 完成的前端检查为 63 个测试文件、387 项单元测试通过，类型检查与暂存构建通过。38 项相关回归于 19:12 完成，另 6 项圈子互动于 19:03 完成。用户视觉验收尚未发生。

最新证据与共享工作区边界见下方“18:40–19:12 续验”；原 16:21 的 327 项单测和 43 项浏览器结果保留作历史记录。当前共享工作区的后续变更不自动纳入候选构建验收。

本轮只重组现有前端入口和布局，没有为这些界面调整新增 API、修改服务端权限规则或数据库结构。共享工作区同时有其他模块的开发，不能用本轮结果代替其他新增功能验收，也不能把整个 Git 差异归为本轮改动。

## 主要文件与交互结果

| 文件 | 本轮调整 |
| --- | --- |
| `frontend/src/views/FeedView.vue` | 缩短首页横幅；快捷发布保留一个主操作；组合搜索与筛选；首页偏好移到列表之后的折叠区 |
| `frontend/src/components/ContentSearchFilters.vue` | 筛选默认收起；收起后仍显示条件名称、计数和清除入口；保留现有查询行为 |
| `frontend/src/views/CircleView.vue` | 首层保留动态、共同回忆、相册；次要工具收进“圈子工具”；管理入口按既有角色显示 |
| `frontend/src/views/ProfileView.vue` | 收藏、草稿作为常用入口；个人记录先于“更多空间工具”；设置保留账号安全等入口 |
| `frontend/src/components/PostCard.vue` | 编辑、删除、举报、屏蔽移到可用键盘打开的“更多”菜单；置顶、互动保留 |
| `frontend/src/App.vue`、`frontend/src/styles/social-shell.css` | 私信与发现进入既有导航；有列表搜索的页面不再重复显示顶部搜索；桌面右栏改为现有接口提供的最近浏览及去重圈友，移除重复圈子列表与装饰性发布按钮；手机五项底部导航保持可达 |
| `frontend/src/style.css`、`frontend/src/styles/content-organization.css` | 正文字号至少 14px；修正旧移动端横幅样式覆盖；压缩留白并保留完整安全提醒与主要操作的 44px 触摸高度 |

组合搜索、内容筛选、草稿照片、圈子管理、通知定位、投票、举报屏蔽和公开分享均沿用原有服务端权限与接口。

## 16:21 阶段首屏实测

首张记录位置使用 `getBoundingClientRect().top + scrollY`，页面从顶部打开；测试视口高度为 1000px。测量结果包含安全提醒的真实占位，不减去提醒高度。

| 视口宽度 | 有完整账号安全提醒 | 无账号安全提醒 | 记录正文字号 |
| --- | ---: | ---: | ---: |
| 320px | 468.58px | 404.83px | 14px |
| 390px | 468.58px | 391.00px | 14px |
| 430px | 468.58px | 391.00px | 14px |
| 1440px | 472.67px | 420.00px | 14px |

上述八组测量均满足实际顶部不晚于 480px，无横向溢出。较早的测试曾扣除安全提醒高度，该判定已经删除；最终断言直接检查实际顶部。提醒完整保留，只在存在提醒时进一步压缩装饰横幅。

以上为隔离测试账号和标准夹具的结果，不承诺所有自定义文字、浏览器缩放及真实手机字体组合都具有相同像素值。

## 16:21 阶段验证结果与证据

证据目录为 `runtime/layout-final-validation-20261126/`，受 Git 忽略，不提交运行日志、附件或构建产物。下表的证据文件均相对于该目录。

| 验证 | 最终结果 | 证据 |
| --- | --- | --- |
| 前端类型检查 | 通过 | `frontend-final-typecheck.log` |
| 前端单元测试 | 53 个文件、327 项通过 | `frontend-final-unit.log` |
| 相关浏览器回归 | 37 项通过，0 失败、0 跳过、0 flaky | `browser-report.json`、`final-browser-tests.log` |
| 圈子互动浏览器回归 | 6 项通过，进程最终退出码 0 | `circle-browser-tests.log` |
| 暂存构建 | `npm run build -- --stage-only` 通过 | `frontend-final-stage-build.log` |
| 构建器专项 | 2 项通过 | `build-script-tests.log` |
| Java 21 后端快照 | `mvnw.cmd -B -o verify` 通过；854 项中实际执行 433 项、条件跳过 421 项，失败和错误均为 0 | `backend-final-validation.log` |
| 首屏与字号 | 两种提醒状态、四种宽度通过 | `homepage-layout-metrics.json` |

37 项相关回归包含布局层级 5 项、内容整理 2 项、首页偏好 4 项、移动布局 6 项、个人资料交互 5 项、社区流程 10 项、公开分享 3 项、安全流程 2 项。另 6 项覆盖提及、讨论回复、投票、置顶与手机无障碍检查。

键盘检查覆盖圈子工具、个人工具与记录菜单；角色检查覆盖普通成员看不到管理入口。Axe 自动检查随相关用例执行通过，只代表被测页面区域。照片相关旧测试已补齐实际的导入预览与确认步骤，草稿测试先确认照片再显式保存，没有绕过现有确认保护。

截图检查使用一次合图，包含手机首页两种提醒状态、圈子工具、个人页和桌面首页；合图为 `visual-contact-sheet.jpg`。最终浏览器截图保存在 `browser-results/`。

圈子互动测试在六项用例执行完成后，Windows 测试服务清理阶段未自行结束；核实进程命令行后清理本轮 `5187 / 18087` 隔离服务，Playwright 输出 `6 passed` 并以 0 退出。`5174 / 18086` 隔离服务也已结束。核对时网站 `5173 / 18082 / 3000` 进程仍分别为 50584、49108、10176。

## 后端与共享工作区边界

最终 E2E 统一使用 `runtime/layout-final-validation-20261126/backend-final/target/zhijian-api.jar`，来自约 16:04 创建的独立后端源码副本，16:05:38 完成 `verify`。测试使用独立 H2 内存库与本机测试附件，关闭邮件和定时通知，没有对真实账号或远程服务进行测试写入。

较早的 `backend-current` 副本为 845 项中执行 430 项、跳过 415 项；该结果不作为最终后端结果。发现反馈模块文件变化后重新创建了 `backend-final`，最终以 854 项结果为准。

验证期间工作区继续出现回忆征集、媒体与时间胶囊等其他改动；比较记录见 `backend-final-source-comparison.json`。这些变化未覆盖或回退，也没有纳入上述后端快照验收。浏览器运行期间 `App.vue`、`FeedView.vue` 也有外部变化；最终前端类型检查、327 项单测和暂存构建是在其后重新执行，浏览器结果仍对应各用例当时读取的源码。新增回忆征集等功能需要自身专项验收。

交付前最后一次哈希复核发现，`App.vue`、`FeedView.vue` 相比 16:21 最终检查开始时仍有变化，已记录在 `final-result.json` 的 `frontend.driftSinceFinalChecks`。上述通过结果只对应各次检查当时的源码状态与保存的候选构建，不代表当前整个共享工作区已完成验证；本轮没有继续覆盖这些变化或将它们计为已验收。

## 构建位置与网站入口影响

本轮最终暂存产物固定为：

`runtime/frontend-builds/2026-11-26T08-21-13.552Z-5d8438ba-f0ea-4d6d-a8a5-1700f8cd8dbd/dist`

共享的 `runtime/frontend-build-latest.json` 可能由其他工作更新，复查本轮产物时应使用上述固定路径。

本轮前面的普通 `npm run build` 曾触发项目构建脚本的默认发布行为，替换了本地 `frontend/dist/index.html`。这是验证过程中已经发生的影响；不能描述为整轮未改变网站。之后所有构建都使用 `--stage-only`，最终暂存产物没有发布。

最终暂存构建前后，本地入口 SHA-256 均为：

`D6E61FD34E4E85F7CFF25A6446AF39141E3B8332CBBC58A184BB34F260B3991B`

原先基线入口哈希记录于 `baseline.json`。本轮没有自行回退入口，避免覆盖共享工作区其他已生效变更。没有以最终候选产物替换网站，没有重启真实后端或升级真实数据库；本轮也没有提交或推送整个共享工作区。

## 16:21 阶段复跑命令（历史）

以下旧 JAR 仅对应当时的前端，不应再与新增照片人物等接口后的当前前端混用；最终候选复跑见本文末尾。

在 `frontend/` 中运行：

```powershell
npm run typecheck
npm test
npm run build -- --stage-only
$env:BETWEEN_LAYOUT_VALIDATION_JAR='runtime/layout-final-validation-20261126/backend-final/target/zhijian-api.jar'
npx playwright test --config playwright.layout.config.ts
$env:BETWEEN_CIRCLE_INTERACTIONS_JAR='runtime/layout-final-validation-20261126/backend-final/target/zhijian-api.jar'
npx playwright test --config playwright.circle-interactions.config.ts
```

JAR 环境变量由启动脚本相对于项目根目录解析。复跑会重新创建隔离内存库；若缺少上述本机验证副本，应先从所需源码快照独立构建 JAR，不能使用真实服务替代。

## 18:40–19:12 续验

### 衔接修正与覆盖

- `frontend/src/views/FeedView.vue` 保留简洁首页唯一组合搜索，不再在无搜索词时误显示搜索结果标题；欢迎区和手机原有发布入口均使用现有发布器。
- `frontend/src/components/ContentSearchFilters.vue` 保留已加载作者选项，收起后仍显示作者名称、条件数与清除入口。
- `frontend/src/views/FeedView.test.ts` 补齐易用设置 store mock，恢复动态页单测。
- `frontend/src/App.vue` 与 `frontend/src/styles/social-shell.css` 的桌面右栏展示可打开的最近浏览及真实圈友；圈友按用户 ID 去重、排除本人。记录和成员继续来自已有授权接口，不表示朋友当前在线。
- `frontend/tests/layout-hierarchy.spec.ts` 补验最近浏览重新打开、跨账号清空圈友、圈友去重、简洁首页搜索及清除、原有发布器、折叠作者名称。圈子工具改为逐项核对原有入口，兼容其他模块新增入口，同时保留普通成员无管理菜单的断言。

### 固定候选及最终结果

前端固定候选为：

`runtime/frontend-builds/2026-11-26T10-49-56.525Z-c1a4c5f9-6c6d-4f20-a841-827b01f7c486/dist`

候选构建只在本机隔离测试端口 `5174 / 5187` 提供静态预览；没有用开发服务器持续变化的源码代替该候选。测试后端使用独立 H2 内存库，关闭邮件及定时通知。两套浏览器测试分别使用重新启动的内存库，以免互相污染初始示例数据。

证据目录为 `runtime/layout-continuation-20261126/`，以下文件均相对该目录，运行资料继续受 Git 忽略：

| 验证 | 最终结果 | 证据 |
| --- | --- | --- |
| 类型检查 | 通过 | `final-typecheck.log` |
| 单元测试 | 63 个文件、387 项通过 | `final-unit.log` |
| 暂存构建 | 通过，构建前后本地网站入口哈希相同 | `final-stage-build.log`、`final-frontend-result.json` |
| 布局及相关浏览器回归 | 38 项通过，失败、跳过、flaky 均为 0，进程退出码 0 | `pinned-browser-report.json`、`pinned-browser-tests.log`、`pinned-browser-exit.json` |
| 圈子互动回归 | 6 项通过，失败、跳过、flaky 均为 0，进程退出码 0 | `pinned-circle-report.json`、`pinned-circle-tests.log`、`pinned-circle-exit.json` |
| 候选输入及工作区变化 | 记录输入哈希与后续变化 | `source-final-before.json`、`source-final-drift.json` |
| 配套后端快照 | 记录与当前后端源码的差异和 JAR 哈希 | `backend-source-comparison.json` |

38 项包含 6 项布局层级、4 项首页偏好、2 项内容整理、6 项移动布局、5 项个人资料、10 项社区流程、3 项公开分享及 2 项安全流程。原有 320 / 390 / 430 / 1440px 无横向溢出、首张记录实际顶部不晚于 480px、正文至少 14px、键盘开合与自动无障碍断言均在固定候选上再次通过。此次未再次查看截图；浏览器截图仅作为测试产物保存。

测量附件提取至 `homepage-layout-metrics.json`：有安全提醒时首张记录顶部为 468.58–472.67px，无提醒时为 391–420px；四种宽度的记录正文均为 14px。测量对应固定候选，不自动覆盖后续样式改动。

### 快照配套与失败处置

本次 E2E 最终使用 `runtime/shared-items-validation-20261126/final-backend-183037927/target/zhijian-api.jar`。该快照已有 18:33:43 的 Java 21 `verify` 成功记录，见 `runtime/shared-items-validation-20261126/backend-clean-final-verify.log`：共 1048 项，实际执行 535 项、条件跳过 513 项，失败与错误均为 0。本次核对了记录与 JAR，并将该 JAR 用于上述两套浏览器测试；未把此结果描述为当前整个后端源码重新跑过测试。

最初使用 16:04 的旧快照运行当前前端时，37 项通过、1 项照片大图失败。原因是前端新增照片人物接口，旧 JAR 不提供该接口，大图按权限丢失处理；换为配套的新快照后，照片说明及排序原测试通过，没有删减断言或绕过授权。早先 `layout-closeout` 副本因重复 V52 迁移失败，未用于最终候选或最终验收。

固定候选首次合并圈子互动套件时，其端口断言要求 `5187`，合并配置为 `5174`，导致 6 项未进入业务步骤；已用独立配置修正。之后复用同一内存库又触发圈子被前一套测试改名、记录数增加的夹具污染；最终为两套分别重建内存库，6 项与 38 项均独立完成且退出码为 0。失败日志保留为 `pinned-browser-port-failure.log`、`pinned-circle-fixture-failure.log`、`pinned-browser-fixture-failure.log`，不计作最终通过结果。

### 共享工作区与发布边界

19:12 哈希复核时，相比 18:49 检查开始的输入，`frontend/src/style.css`、`frontend/src/views/DraftCollaborationsView.vue`、`frontend/src/views/DraftCollaborationView.vue` 及 `frontend/tests/core-fixes.spec.ts` 已发生后续变化。未覆盖或回退这些内容；44 项浏览器通过结果对应上述固定构建，不代表这些后续变化已通过同样回归。

18:40 首次类型检查曾读取到协作写作页面尚未完成的修改；再次读取时该页面已更新，随后 18:50 类型检查、387 项单测及暂存构建均通过，本任务未替换该模块实现。后端当前源码也仍与所用快照有差异，具体文件以 `backend-source-comparison.json` 为准。

本次两轮 `--stage-only` 构建各自前后入口哈希一致，未将最终候选发布到本地 `frontend/dist` 或远程。两轮间入口哈希变化是共享环境中的其他改动，不归因于本次暂存构建。原先普通构建曾替换本地入口的历史影响见前文，不能据此声称整轮从未改变网站。

### 最终候选复跑

本机运行资料及固定候选仍在时，在 `frontend/` 中分终端运行。先启动静态预览：

```powershell
node ../runtime/layout-continuation-20261126/serve-pinned.mjs
```

再启动一份全新隔离内存库后端：

```powershell
$env:BETWEEN_LAYOUT_VALIDATION_JAR='runtime/shared-items-validation-20261126/final-backend-183037927/target/zhijian-api.jar'
$env:BETWEEN_LAYOUT_VALIDATION_PORT='18086'
node ../scripts/run-layout-e2e.mjs
```

后端就绪后执行一套测试：

```powershell
npx playwright test --config ../runtime/layout-continuation-20261126/playwright.circle-pinned.mjs
```

随后结束本轮 `18086` 测试后端并重新执行上述后端启动命令，确保新内存库再执行另一套：

```powershell
npx playwright test --config ../runtime/layout-continuation-20261126/playwright.pinned.mjs
```

两套共享静态候选，但不可复用同一已被测试修改的示例数据库。完成后结束测试后端及静态预览。若本机运行资料已清理，应重新准备与所需前端配套的后端和候选，不能拿真实服务代替。

## 当前源码收尾审计

在上述固定候选验证之后，又以当前共享工作区源码重新做了一轮收尾核对，没有继续复用旧后端快照：

- 当前后端源码使用 Java 21 执行 `mvnw.cmd -B -o package -DskipTests`，成功生成 `backend/target/zhijian-api.jar`。这一步是打包验证，不等同于重新执行完整后端测试套件。
- 当前前端的类型检查、已有 387 项单元测试和新增测试文件的格式检查均通过；本轮新增 `frontend/tests/layout-hierarchy.spec.ts`，覆盖圈主、管理员、普通成员、待审批账号的菜单边界、待审批数量、归档后阅读与恢复、普通成员退出，以及站点导航、举报和屏蔽入口。
- 当前源码配套的 Playwright 布局配置共运行 40 项浏览器回归，结果为 `40 passed`，失败、跳过和 flaky 均为 0。证据见 `runtime/layout-completion-audit-20261127-e2e-full.log` 与 `runtime/layout-completion-audit-20261127-e2e-full.json`。
- 角色回归首次失败是测试直接调用归档接口时没有按接口要求处理请求体/CSRF，随后修正测试夹具并改为通过页面已有的恢复操作触发界面状态更新；修正后角色与导航专项 2 项均通过，证据见 `runtime/layout-completion-audit-20261127-e2e-new3.log`。
- 当前前端执行普通 `npm run build` 成功，构建输出位于本机运行资料目录。项目构建脚本会更新本地 `frontend/dist` 入口；这不是远程部署，本轮没有推送、购买资源或修改远程服务。

本轮测试使用的隔离端口 `5174`、`18086` 在收尾时已无对应测试进程；工作区中原有的 `5173`、`18082`、`3000` 和 `8080` 服务未停止。共享工作区仍包含其他并行模块的已修改和未跟踪文件；本审计没有把整个 Git 差异归入本轮，也没有提交或推送。

## 当前目标完成前的最终复核

为确认验证没有停留在上一轮快照，本次再次针对当前工作区源码执行：

- 前端 `npm run typecheck`：通过。
- 前端 `npm test`：63 个文件、387 项测试全部通过。
- `npx prettier --check tests/layout-hierarchy.spec.ts`：通过。
- 前端 `npm run build -- --stage-only`：通过；仅生成并校验隔离构建目录，没有替换正在使用的网站入口。
- 后端在项目约定的 Java 21（`C:/Users/49084/.jdks/jdk-21.0.13+9`）下执行 `mvnw.cmd -B -o test`：1,075 项执行测试通过，0 failures，0 errors，529 skipped，Maven BUILD SUCCESS。
- 后端当前源码执行 `mvnw.cmd -B -o package -DskipTests`：成功生成 `backend/target/zhijian-api.jar`。
- 使用当前隔离前端与配套测试后端执行 `npx playwright test --config playwright.layout.config.ts`：40 passed，0 failed，0 skipped，0 flaky。

本次直接证据分别记录于 `runtime/layout-goal-final-20261127-e2e.log`、`runtime/layout-goal-final-20261127-backend-test-jdk21.log`、`runtime/layout-goal-final-20261127-backend-package.log`、`runtime/layout-goal-final-20261127-unit.log` 和 `runtime/layout-goal-final-20261127-stage-build.log`。其中后端测试明确使用 Java 21；先前默认运行时的结果不作为本次项目约定环境的主要依据。验证结束后，隔离端口 `5174`、`18086` 无监听进程，原有开发服务未停止。



