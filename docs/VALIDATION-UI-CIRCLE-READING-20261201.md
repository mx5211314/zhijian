# 圈子首页阅读效率验收记录（2026-12-01）

## 结论与范围

本轮圈子首页纵向收紧与阅读效率调整已完成。在无公告、无待办、短简介的测试圈子中，320 / 390 / 430 / 1440px 四档宽度、820px 高视口均能在首屏读到首条记录正文。320px 正文起点由旧构建约 1035px 提前到约 582px，提前约 452px。

最终 Chromium 回归 44 项全部通过，无跳过、无重试、无 flaky；前端 107 个测试文件的 675 项单元测试通过；类型检查和隔离生产构建成功；Java 21 后端实际通过 833 项，另有 728 项 MySQL 条件测试跳过，失败与错误均为 0。

本记录仅确认实际执行的范围。工作区存在其他任务的并行改动，不将整个未提交 diff 归入本轮。设计与接口边界见 [圈子首页阅读效率调整](UI-CIRCLE-READING-20261201.md)。

## 本轮调整

| 文件 | 调整 |
| --- | --- |
| `frontend/src/views/CircleView.vue` | 圈名从封面图片中移入自然排版的标题区；保留私密 / 归档状态；长简介可完整展开与收起，切换圈子重置；返回链接并入封面；排序并入记录标题栏；主要导航减少换行，完整工具分组保留 |
| `frontend/src/views/CircleView.vue` | 默认手机封面 48px、自定义照片封面至少 128px；保留媒体 ID、响应式图片与焦点位置；主要按钮至少 44px；大字管理入口独占一行靠右，欢迎入口可换行 |
| `frontend/src/components/CircleHomeAttention.vue` | 无申请 / 活动的紧凑链接行减少周围留白；公告、申请、活动、加载与失败状态继续在原有位置展示 |
| `frontend/src/styles/hierarchy-refinement.css` | 通知分类两位未读数在等宽按钮内换行时收紧上下间距，保留完整文字、未读数、全部入口与至少 44px 点击高度 |
| `frontend/tests/circle-home-hierarchy.spec.ts` | 新增四档首屏正文、长圈名 / 简介与圈子切换、自定义封面 / 焦点及组合放大检查 |
| `frontend/tests/visual-refinement.spec.ts` | 保留逐个菜单按钮的实际命中检查，失败时补充命中元素及尺寸，定位遮挡问题 |
| `frontend/src/components/Occasions.test.ts` | 与并行任务已改为自动保存的提醒组件同步：校验保存结束与父组件回写后的实际字段，不再读取已移除的 `dirty` 状态 |
| `frontend/playwright.circle-reading.config.ts` | 必须显式指定受测构建，将构建路径及后端 JAR 写入报告 metadata，隔离本轮测试输出 |

本轮不新增或修改 API、数据库、成员权限、排序游标、草稿及发布逻辑。

## 四档首屏实测

场景：820px 高视口，短圈名、短简介、默认封面、无公告和待办，存在一条正常记录。以下为首条记录的正文起点，不是卡片或标题起点。

| 视口宽度 | 正文起点 y | 正文高度 | 默认封面高度 |
| --- | ---: | ---: | ---: |
| 320px | 582.31px | 50.38px | 48px |
| 390px | 559.52px | 25.19px | 48px |
| 430px | 559.52px | 25.19px | 48px |
| 1440px | 567.91px | 25.19px | 72px |

旧构建基线在 320px 时正文 y 为 1034.67px，新增首屏断言按预期失败。最终断言要求正文至少露出 24px 且底部小于 740px，避开手机底部导航。基线日志：`runtime/ui-circle-reading-baseline-20261201.log`；最终逐项尺寸附在浏览器报告中，并提取到 `runtime/ui-circle-reading-20261201/verified-evidence.json`。

真实公告、待办和活动仍优先于记录；长名称、长简介、自定义封面和组合大字模式允许页面自然增高，不承诺所有内容场景均在首屏展示正文。

## 浏览器与操作验收

运行命令：在 `frontend` 目录显式设置下述固定构建与后端环境变量后，运行 `npx playwright test --config playwright.circle-reading.config.ts`。最终 44 项全部通过，耗时约 110 秒，`retries: 0`。

- 四档宽度首屏正文可读、无横向溢出，排序、发布、工具与管理入口均保留至少 44px 点击高度。
- 长圈名自然换行；完整简介展开 / 收起、焦点保留、切换圈子与返回后状态重置均通过。
- 自定义封面媒体与焦点不变，响应式图片允许 `width` 查询参数；320px 叠加系统 200% 字号、大字及高对比模式，所有工具仍可操作且无横向溢出。
- 真实接口完成公告新增保存、待审申请、活动详情、相册与成员导航；角色差异、归档、权限失效、活动错误重试和手动分页通过。
- 管理菜单在四档宽度与普通 / 大字模式下逐个检查按钮实际命中，避免入口被桌面侧栏或其他元素遮挡。
- 路由清单与源码匹配：49 个不同路由模式，合计 212 次四档宽度测量，无运行时错误、横向溢出或异常接口响应；十二个圈子页签单独通过。
- 通知八类深链、键盘操作、两位未读数布局、axe 检查、系统强制配色、照片排序、慢上传期间编辑、草稿恢复及发布回归通过。

最终日志：`runtime/ui-circle-reading-browser-20261201.log`。结构化报告：`runtime/ui-circle-reading-20261201/browser-report.json`，其中 `expected=44`、`unexpected=0`、`skipped=0`、`flaky=0`。

本轮包含 DOM、尺寸、焦点、实际点击命中与交互检查，不等同于真机或所有页面的人工视觉验收。

## 构建、单元测试与后端

- 前端：`npm test`，107 个文件、675 项通过。日志：`runtime/ui-circle-reading-unit-final-20261201.log`。
- 类型检查与隔离构建：`npm run build -- --stage-only`，`vue-tsc -b` 与 Vite 生产构建通过。日志：`runtime/ui-circle-reading-build-20261201.log`。
- Java 版本：`21.0.13`。后端使用 `backend/mvnw.cmd -B -q -f runtime/lightweight-experience-20261201/backend/pom.xml test` 重跑。168 个测试套件共 1561 项，833 项实际执行通过、728 项跳过，失败 0、错误 0。
- 728 项跳过原因均为 `Environment variable [BETWEEN_MYSQL_TEST] does not exist`，不能记为 MySQL 验收通过。后端日志：`runtime/ui-circle-reading-backend-20261201.log`。
- 测后逐文件 SHA-256 比较：当前 `backend/src` 与受测快照均 735 个文件，无修改或缺失；`pom.xml` 也一致。结果已写入固定证据文件。
- `git diff --check` 对本轮相关文件通过；仅存在 Git 的 LF / CRLF 提示。

## 固定受测版本

避免并行构建改写 latest 指针，以下路径取自最终报告 metadata，并已与独立记录交叉核对：

- `BETWEEN_VISUAL_REFINEMENT_DIST=runtime/frontend-builds/2026-12-01T02-44-34.483Z-87778093-e1b2-410b-9d86-55653c0b0634/dist`（实际运行环境变量使用该目录的绝对路径）。
- `BETWEEN_LAYOUT_VALIDATION_JAR=runtime/lightweight-experience-20261201/backend/target/zhijian-api.jar`。
- 入口 `index.html` SHA-256：`6c5f09f1ad124f4b79c6428389549dd7e668dcd8708d3795fe706e2480a97d58`。
- 后端 JAR SHA-256：`736c461ecd7bf16e85b28f3e06caafdbb7c2a449e61a72186b191081db360471`。
- 独立路径记录：`runtime/ui-circle-reading-tested-dist.txt`；结构化证据：`runtime/ui-circle-reading-20261201/verified-evidence.json`。

本轮只构建并在隔离预览与本机内存数据库中验收，没有切换本地日常站点，也没有远程部署、提交、推送或向真实朋友发送邀请。
