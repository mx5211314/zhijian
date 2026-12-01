# 手势与触摸优化验收 · 2026-11-27

## 结果

本轮交互已实现并通过本地验证。前端全量单测 469 项通过，类型检查和隔离构建通过，Chromium 触摸专项 6 项通过。隔离后端快照的 Maven 测试总计 1111 项，失败 0、错误 0、跳过 539 项；实际执行 572 项。跳过项不计为通过。

## 实现范围

- `frontend/src/lib/touch-gestures.ts`：共用单指方向锁定、阈值、多指/取消/缩放保护和滚动链顶部判断。
- `frontend/src/components/PhotoViewer.vue`：左右滑动切换相邻照片，首尾不循环；保留逐张服务端鉴权、方向键和按钮，人物标记期间不翻页。
- `frontend/src/components/PullToRefresh.vue`：顶部下拉、达到阈值松手刷新、刷新中去重及失败重试。接入日常、共同记录、收藏、圈子目录、圈内记录、相册和个人记录；刷新复用当前页面的数据加载与筛选。
- `frontend/src/components/BaseModal.vue`：顶部标题/正文空白区下滑关闭，输入控件、照片操作区、已滚动内容和提交状态不触发；关闭沿用原有事件和焦点恢复。
- `frontend/src/styles/touch.css`：窄屏及粗指针的主要操作目标至少 44 × 44 CSS px，并统一底部安全留白。紧凑日期网格保留自身布局。
- `frontend/src/composables/use-bottom-navigation.ts` 和 `frontend/src/App.vue`：观察底部导航实际高度，正文和悬浮反馈使用同一个高度变量。使用 `border-box` 观察，修复仅安全区 padding 改变时高度不更新的问题。
- `frontend/src/main.ts`：引入触摸样式。本轮接入保留同一工作区的其他并行改动。

设计和接口约定见 `docs/DESIGN-TOUCH-20261127.md`。本轮不新增后端接口或修改权限规则。

## 验证结果

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 前端全量 Vitest | 469 / 469 通过 | `runtime/touch-20261127/unit-report.json` |
| `vue-tsc --noEmit` | 通过，无诊断 | `runtime/touch-20261127/typecheck.log` |
| Vite 隔离生产构建 | 通过 | `runtime/touch-20261127/build.log` |
| Playwright 触摸专项 | 6 / 6 通过，无跳过或 flaky | `runtime/touch-20261127/browser-report.json` |
| 后端快照 `mvn test` | BUILD SUCCESS；1111 总计，539 跳过，0 失败/错误 | `runtime/touch-validation-20261127-1795742952622/backend-tests.log` |
| 后端快照打包 | BUILD SUCCESS | `runtime/touch-validation-20261127-1795742952622/backend-package.log` |

浏览器专项覆盖：

1. 页面和触点滚动链在顶部才下拉刷新；短滑、上滑、横滑、双指、取消、输入框、嵌套滚动及从中部到顶部均不误触；请求期间不重复触发，失败后能重试。
2. 弹窗标题下滑关闭并恢复焦点；反向/短滑、多指、取消、输入、内部滚动和提交中不关闭。
3. 照片左右原生触摸流切换、首尾边界、人物标记兼容；纵滑、短滑、多指和取消不切换。
4. 日常、共同记录、收藏和个人记录下拉刷新；错误后再次下拉能恢复。
5. 圈子目录、圈内记录和相册分别刷新当前列表，相册“未注明时间”筛选保持不变。
6. 320 / 390 / 430 CSS px 和大字模式的主要点击区、无横向溢出、末尾操作与底部导航间距；模拟导航底部 padding 增加并确认留白同步；900px 粗指针屏幕的新建按钮尺寸。

测试代码位于 `frontend/src/lib/touch-gestures.test.ts`、`frontend/tests/touch-gestures.spec.ts` 和 `frontend/tests/fixtures/touch-harness.*`。普通触摸流使用 Chromium CDP，取消/多指等边界另用合成 TouchEvent；不是实体手机验收。移动页面截图已做一次整体视觉检查。

## 隔离与复现

- 后端在 `runtime/touch-validation-20261127-1795742952622/backend` 的源码快照中测试、打包，不竞争共享 `backend/target`。结果仅证明该快照，不将其他任务后续改动视为已覆盖。
- 前端产物写入该目录的 `frontend-dist`，没有发布到站点使用的 `frontend/dist`。
- 浏览器使用前端端口 5199、后端端口 18129；后端是独立 H2 内存库和 `runtime` 下的附件目录，禁用真实邮件及通知/纪念日调度，并清除继承的数据库与邮件环境配置。
- 通过 `scripts/run-touch-e2e.mjs` 启动验证后端；`BETWEEN_TOUCH_VALIDATION_JAR` 可指定隔离构建的 JAR。`frontend/playwright.touch.config.ts` 默认启动两个验证服务；已有本轮隔离服务时使用 `BETWEEN_TOUCH_EXTERNAL_SERVER=true`。
- 前端单测：在 `frontend` 执行 `node node_modules/vitest/vitest.mjs run`。类型检查：`node node_modules/vue-tsc/bin/vue-tsc.js --noEmit`。
- 触摸专项：在 `frontend` 执行 `node node_modules/@playwright/test/cli.js test --config playwright.touch.config.ts`。

未部署远程服务，未升级主数据库，未发送邀请。实体 iOS Safari、Android 浏览器及设备真实安全区仍需设备验证，当前结果为本地桌面 Chromium 触摸仿真验收。
