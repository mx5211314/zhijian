# 空状态、活动退出与保存反馈验收（2026-12-01）

## 结果与范围

五项修正已完成。最终前端类型检查、正式隔离构建、687 项单元测试和 10 项浏览器回归通过；Java 21 后端隔离副本执行 1561 项，其中 833 项通过、728 项跳过，零失败、零错误。

共享工作区已有大量未提交改动。本轮只处理下列五项及其验证；全量结果覆盖当时共享源码或隔离快照，不能把全部工作区改动归为本轮。后端业务源码、API、数据库结构及权限规则未因本轮五项修正改变。

## 实现位置

| 项目 | 文件 | 结果 |
| --- | --- | --- |
| 个人页空状态 | `frontend/src/views/ProfileView.vue`、`frontend/src/views/ProfileView.test.ts` | 全部、照片、共同回忆分别说明当前结果；照片为空不再误称从未记录。有圈子时发起共同记录，无圈子时进入圈子页。 |
| 活动退出 | `frontend/src/components/ActivityEditorModal.vue`、`frontend/src/components/Activities.test.ts` | 编辑已有活动显示“取消编辑”；键盘触发只关闭表单，没有活动写请求，重新读取仍为 `PLANNED`。日期校验断言对齐现有字段级错误。 |
| 保存与读取反馈 | `frontend/src/stores/space.ts`、`frontend/src/stores/space.test.ts`、`frontend/src/components/ListRefreshNotice.vue`、`frontend/src/App.vue` | 成功提示不受旧读取错误污染；持久刷新提示可再次尝试，成功清除。重复点击与退出后的迟到结果有单测覆盖。 |
| 文字头像 | `frontend/src/lib/avatar-label.ts`、`frontend/src/lib/avatar-label.test.ts` | 最多两个完整字素、稳定字号，完整昵称与无障碍名称保留。覆盖中文、英文、空昵称、组合字符和家庭表情。 |
| 草稿说明 | `frontend/src/views/DraftsView.vue` | “暂时没有草稿”；“写到一半的内容，可以保存在这里。” |

保存资料的浏览器回归还发现初始化监听的竞争：旧监听每次返回新的数组，同账号资料对象替换也会引发第二次列表读取，中止保存后的读取。现改为分别监听账号 ID 和页面类型。

## 验证记录

- `npm run typecheck`：通过。
- `npm test`：109 个文件、687 项全部通过。日志：`runtime/ui-result-clarity-20261201/frontend-tests-final.log`。
- `npm run build -- --stage-only`：类型构建、Vite 构建和资产完整性检查通过。日志：`runtime/ui-result-clarity-20261201/frontend-build-final.log`。
- Java 21 隔离副本执行 `mvnw.cmd -q package`：退出码 0；168 个套件，1561 项，零失败、零错误、728 项跳过。首次隔离副本缺少 `../docs/schema-dictionary.json`，两项测试报错；补齐仓库现有数据字典后完整重跑通过，未修改断言规避错误。日志与 XML：`runtime/ui-result-clarity-20261201/backend-tests.log`、`runtime/ui-result-clarity-20261201/backend/target/surefire-reports/`。
- `frontend/playwright.result-clarity.config.ts`、`frontend/tests/result-clarity.spec.ts`：正式隔离构建上 10 项全部通过，零跳过、零重试、零意外结果。报告：`runtime/ui-result-clarity-20261201/browser-report.json`；日志：`runtime/ui-result-clarity-20261201/browser-run.log`。
- `git diff --check`：本轮涉及文件通过，仅有 Git 的 LF/CRLF 提示。

浏览器使用本机 Chromium、独立测试账号和独立 H2 内存库，前端端口 5211、后端端口 18131；不复用已有服务，不连接实际开发数据库。

固定受测前端：`runtime/frontend-builds/2026-12-01T03-10-42.849Z-4c2e15b9-0d5a-4bd7-8639-ecf6492f4e87/dist`。

固定验证 JAR：`runtime/ui-result-clarity-20261201/backend/target/zhijian-api.jar`。SHA256：`736C461ECD7BF16E85B28F3E06CAAFDBB7C2A449E61A72186B191081DB360471`。

## 浏览器覆盖

1. 320、390、430、1440px：个人页现有文字记录、照片和共同回忆空结果及操作、返回全部记录、草稿说明、头像尺寸与完整名称；检查横向溢出和相关按钮至少 44px。
2. 相同四种宽度：打开已有活动、进入编辑、键盘执行“取消编辑”，确认没有活动修改请求，活动标题和状态不变。
3. 保存后对 `/api/circles/page` 注入 503：一个读取操作按现有策略请求三次，无额外初始化读取；资料只写入一次，成功提示保持 `role="status"` 且没有错误色。刷新提示在四种宽度可操作；失败后仍可重试，恢复接口后提示消失，写入次数始终为 1，后端资料已保存。
4. 320px 触摸模式、大字和高对比：无圈子的共同回忆空状态可触摸“去圈子看看”并正确导航。

人工看图仅两次，检查修复后的 390px 草稿空状态及保存/刷新分离提示；其他尺寸以 DOM、计算样式、边界和交互断言验收，未重复看图。图片保存在浏览器输出目录。

## 交付边界

- 构建仅暂存，没有替换当前网站目录，没有远程部署、提交或推送。
- 未新增 API、迁移或成员权限规则，测试未发出朋友邀请。
- 728 项跳过不计通过；本轮未单独进行 MySQL 或真实手机设备验收，Chromium 手机尺寸和触摸模拟不等同真机。
- 验证产物和日志仅保留在本机 `runtime/`，不提交这些运行文件。
