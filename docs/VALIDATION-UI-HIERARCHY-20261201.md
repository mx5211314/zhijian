# 信息层级调整验收记录（2026-12-01）

## 结论与范围

本轮信息层级、手机入口及发布顺序调整已完成。前端类型检查和隔离生产构建成功，107 个单元测试文件中的 675 项测试通过；Java 21 后端套件实际执行通过 833 项、跳过 728 项，失败与错误均为 0；最终 Chromium 回归 41 项全部通过，无跳过、无重试、无 flaky。

这份记录覆盖本轮明确调整及实际运行的场景。工作区包含其他任务的并行改动，不把整个未提交 diff 归入本轮。设计与接口边界见 [本轮设计](UI-HIERARCHY-ITERATION-20261201.md)。

## 已完成调整

| 范围 | 实际调整 | 主要实现 |
| --- | --- | --- |
| 手机认证页 | 缩短封面与表单前空白，账号、密码和登录按钮进入测试首屏 | `frontend/src/styles/hierarchy-refinement.css` |
| 桌面侧栏 | 常用圈子提前；记录工具与账户管理分组；当前分组自动展开并保留键盘操作 | `frontend/src/App.vue` |
| 圈子首页 | 无公告和待办时收紧占位；管理员保留添加入口；添加公告后关闭管理菜单，避免覆盖保存操作 | `frontend/src/components/CircleHomeAttention.vue`、`frontend/src/views/CircleView.vue` |
| 通知分类 | 三个常用入口与全部八类次级选择保留深链；手机采用等宽列，非空未读数在按钮内换行 | `frontend/src/views/NotificationsView.vue`、`frontend/src/styles/hierarchy-refinement.css` |
| 个人页 | 收藏、草稿入口压成一行；次级工具按需展开，使个人内容提前 | `frontend/src/views/ProfileView.vue` |
| 发布 | 正文先于类型、归属等信息；持续说明当前范围；保留草稿、附件、权限与发布预检查 | `frontend/src/components/ComposerModal.vue` |
| 无障碍 | 首页一级标题保留；安全提醒提供状态播报；私信说明和时间对比度调整；组合放大时安全链接换行 | `frontend/src/views/FeedView.vue`、`frontend/src/components/AccountSecurityNotice.vue`、`frontend/src/styles/hierarchy-refinement.css` |

认证路由原本就没有站内导航，本轮没有重复拆分认证外壳。原生 `dialog` 本身位于顶层，不能仅凭截图认定底栏遮挡；本轮另外隐藏弹窗打开期间的底栏，并用按钮命中、视口与焦点断言核对。

## 最终验证证据

### 前端与构建身份

- `npm test`：107 个文件、675 项测试通过，日志为 `runtime/ui-hierarchy-unit-final-20261201.log`。
- `npm run build -- --stage-only`：类型检查、Vite 生产构建与资源完整性校验通过，日志为 `runtime/ui-hierarchy-build-final-20261201.log`。
- 本轮 41 项浏览器测试固定使用 `runtime/frontend-builds/2026-12-01T02-03-37.218Z-b59fd47e-76cc-4f39-8507-f20fad732677/dist`。不通过之后可能变化的 `runtime/frontend-build-latest.json` 追认本轮受测构建。
- 构建入口 SHA256、运行后记录的关键源码 SHA256、测试统计与布局测量保存在 `runtime/ui-hierarchy-20261201/verified-evidence.json`。运行后源码哈希用于后续检查漂移，不等同于构建时完整源码快照。

### 后端

- Java `21.0.13`，H2 测试环境；168 个测试套件共发现 1561 项，执行通过 833 项，跳过 728 项，Failures 0、Errors 0。跳过不计为通过。
- 证据为 `runtime/ui-hierarchy-backend-final-20261201.log` 与 `backend/target/surefire-reports/TEST-*.xml`，本轮报告生成于北京时间 09:48—09:50。
- 本轮信息层级调整没有新增 API 或权限规则。后端源码单独通过上述套件；下述浏览器环境使用现有隔离验证 JAR，不能将二者表述为本轮所有后端改动的联合端到端验收。

### 浏览器与布局

- 命令：`npx playwright test --config playwright.hierarchy.config.ts`，通过 `BETWEEN_VISUAL_REFINEMENT_DIST` 指定上述受测构建。
- 最终报告北京时间 10:03:48 开始，耗时约 137 秒；41 passed、0 failed、0 skipped、0 flaky。日志为 `runtime/ui-hierarchy-browser-final-20261201.log`；结构化报告为 `runtime/ui-hierarchy-20261201/browser-report.json`。
- 前端 `127.0.0.1:5188`，后端 `127.0.0.1:18105`；独立 demo/H2、本地测试附件目录，邮件与定时通知关闭。浏览器配置默认隔离 JAR 为 `runtime/ui-comprehensive-refinement/backend-current-20261130/target/zhijian-api.jar`。
- 53 个路由/页面状态 × 320 / 390 / 430 / 1440px，共 212 组测量，没有检测到运行时错误或横向溢出；另检查圈子 12 个页签 × 四档宽度，共 48 组测量。不是人工逐页看图结论。
- 实际操作覆盖：公告新增保存与刷新回读、待审申请及活动导航、圈子角色和归档状态、权限失效清除内容、分页、通知深链与全部分类、收藏表单、圈子排序、手机及桌面照片排序、慢上传期间继续编辑、草稿刷新恢复、矮视口发布按钮命中。
- 键盘与辅助模式覆盖：弹窗正反向焦点环回、嵌套关闭后的焦点恢复、更多菜单后的易用设置、Escape、系统 200% 字号叠加大字和高对比度、减少动态、系统强制配色，以及测试列出的主要页面 axe 检查。

### 可复核的布局结果

- 320 / 390 / 430px 登录按钮顶部约 556px，高 44px；在测试的 820px 高视口内可见。该结论不外推到任意手机高度或软键盘状态。
- 带非空未读数的手机通知分类区从失败时约 184px 降至约 126px；桌面约 77px。保留三个常用入口及全部八类选择，没有通过隐藏计数或缩小字号处理。
- 个人收藏和草稿入口区域四档宽度均约 52px 高。
- 圈子无待办的紧凑区约 50px 高；该场景首条记录顶部仍约 926px（手机）/ 849px（桌面），并未宣称圈子记录已经进入首屏。

## 再次对照与后续优先级

2026-12-01 重新读取以下官方公开页面，仅作为产品结构对照，没有登录、操作或复制对方界面：

- [Day One 功能页](https://dayoneapp.com/features/)：页面将记录、回看、提醒、模板等能力分别说明。本项目据此继续检查记录起步动作是否清楚、辅助设置是否挤占书写区；本轮正文优先和附加选项按需展开已由交互测试核对。
- [Are.na About](https://www.are.na/about)：页面区分 Capture、Arrange、Search、Connect，并说明私密及协作频道。本项目据此检查记录、整理、查找和圈内协作入口是否能够区分；继续保留自定义圈子与原有成员权限，不套用对方的公开协作规则。

对照后的下一优先项是圈子首页的纵向高度：紧凑空态已经缩短，但封面、简介、统计与入口的累计高度仍使首条记录落在测试首屏之外。下一轮应围绕真实内容入口做专项设计和测量，不能把本轮“无横向溢出”当作信息效率已经最佳。当前记录保留这一实际余项，不虚构后续改动已完成。

## 交付边界

- 本轮为本地源码与隔离构建验收；没有切换本机日常站点，没有远程部署、Git commit / push、真实用户邀请或消息发送。
- 未进行完整 MySQL、iOS / Android 真机、系统软键盘或其他浏览器验收；桌面 Chromium 的触摸与缩短视口模拟不能替代这些检查。
- 本轮接续阶段未额外人工加载截图；沿用既定最多两次看图限制，其余使用 DOM、样式、尺寸、焦点、命中与实际交互结果。
- 运行日志、截图、附件与构建留在本地 `runtime/`；不提交本地配置、数据库、用户上传文件或敏感信息。

## 2026-12-02 追加：公开发现入口层级验证

### 竞品对照与设计取舍

- [Locket 官方 App Store 页面](https://apps.apple.com/us/app/locket-widget/id1600525061)把产品描述为面向亲友的照片小组件，好友数限制为 20，并强调不追求关注者数；它支持“窄而亲密”的分享可以形成完整产品主路径，不代表之间也应限制圈子人数或照搬组件形态。
- [Day One 官方导航说明](https://dayoneapp.com/releases/major-navigation-update-with-journals-more-tab/)把 Journals 与回看往日、每日提示、连续记录等 More 内容分开；启发是记录主路径与辅助能力可以分层，而不是所有功能并列。它是 iOS 导航发布说明，不把该结构推定为 Day One 所有平台当前界面。
- [Are.na 官方 About 页面](https://www.are.na/about)强调捕捉内容、在频道中整理、搜索并连接想法，且支持私密或协作使用；它适合解释发现/收集是重要场景的产品，与之间“朋友圈记录优先”的定位不同。
- 综合后采取小步入口调整：桌面稳定一级区保留日常、圈子、共同回忆、通知、私信五个核心路径；公开发现移入可键盘展开、当前路由自动展开的“发现与帮助”组；手机原“更多功能”直达发现。保留路由、公开分享、权限、数据和帮助入口，不下线或删除能力。可能的代价是发现曝光降低；若它承担增长目标，应以实际使用数据复核，而不能仅凭竞品推断。当前未取得站内点击/留存数据，核心路径排序属于产品假设。

### 本次实测

- `npm run typecheck`：通过。
- `npm test -- --run`：110 个测试文件、695 项通过。
- `npm run build -- --stage-only`：通过；独立输出在 `runtime/frontend-builds/2026-12-02T04-46-34.798Z-a9b6a48d-1c18-41a9-88db-432e8e265868/dist`，没有替换本机日常站点。
- `npx playwright test --config playwright.hierarchy.config.ts`：44 项通过（含四档宽度路由、无障碍、圈子页、键盘折叠组、发布和现有功能回归）。该配置使用隔离验证服务；不是远程部署、生产数据验证或真机验收。
- 桌面断言五个一级入口，键盘展开“发现与帮助”并成功打开发现页；手机断言“更多功能”中的公开分享入口仍可见。
- 上述结果仅报告本次已运行测试。没有运行后端测试，也没有重新执行全库所有端到端测试。

## 2026-12-02 接续：移动端个人工具深链状态

- 初次走查发现个人、圈子和回忆工具深链在移动底栏没有当前标记；随后按真实上下文细分，不把所有二级路由统一标成“我的”。
- 个人工具及社区安全归属“我的”；圈子待办、带圈子参数的时间胶囊归属“圈子”；共同回忆协作、个人时间胶囊归属“回忆”。保持路由、功能和内容权限不变。
- 新增 Chromium 回归逐页访问以上工具：在 320 / 390 / 430px 检查移动主入口的 aria-current 与选中态，在 320 / 390 / 430 / 1440px 检查横向溢出。语义调整后的最终定向测试通过。
- npm run typecheck 通过；npm test -- --run 全部通过：110 个测试文件、695 项。
- npm run build -- --stage-only 通过；最终隔离输出为 runtime/frontend-builds/2026-12-02T05-56-31.901Z-9d70ee07-a3bf-49cd-8f3c-87cec4fcdeed/dist，没有替换本机站点。
- 未重跑后端测试、全套 Playwright 或真机测试。

### 接续改动后的最终复核

- 语义归属调整后定向 Chromium 首次发现桌面端没有移动导航，随后将入口状态断言限定于手机并再次执行：1 项通过；在三个手机宽度检查个人工具、社区安全、圈子待办、个人及圈子时间胶囊、共同回忆协作的入口当前态，并在四档宽度检查横向溢出。
- npm run typecheck 通过；npm test -- --run 全部通过：110 个文件、695 项。
- npm run build -- --stage-only 通过；最终隔离输出 runtime/frontend-builds/2026-12-02T05-56-31.901Z-9d70ee07-a3bf-49cd-8f3c-87cec4fcdeed/dist，未替换本机站点。
- 仍未重跑全套 Playwright、后端测试或真机测试。
