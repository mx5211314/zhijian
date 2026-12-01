# 智能整理本地验收记录

验收日期：2026-11-27。对应设计与接口：`SMART-ORGANIZATION.md`。

## 结论与范围

照片线索与重复检测、本机中英文 OCR、待确认摘要、草稿保存发布、日期地点搜索及权限边界已通过本地验收。浏览器分别覆盖开发服务器和前端构建产物；构建产物入口使用页面与 OCR worker 分开的 CSP。

本次前端仅执行暂存构建，未替换正在使用的网站。没有部署远程服务，也未操作主开发数据库。MySQL 测试使用独立临时空库，不能据此认定现有数据库的迁移历史或升级路径已经验证。手机验收使用 Chromium 触屏模拟，未做实体 iPhone / Android 或 Safari 验收。

## 测试结果

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 前端全量单元测试 | 107 个文件、670 项通过 | `runtime/smart-organization/frontend-tests-final.log` |
| TypeScript / Vue 类型检查 | 通过 | `runtime/smart-organization/frontend-typecheck-final.log` |
| 前端暂存构建与产物校验 | 通过 | `runtime/smart-organization/frontend-production.log` |
| 后端搜索、整理、编辑、历史与回收站回归 | 43 项通过，0 失败、0 错误、0 跳过 | `runtime/smart-organization/backend-final-regression.log` |
| 独立 MySQL 搜索和整理权限测试 | 15 项通过，0 失败、0 错误、0 跳过 | `runtime/smart-organization/mysql-r2.log` |
| 开发服务器完整浏览器流程 | 2 项通过 | `runtime/smart-organization/browser-current.log` |
| 构建产物与 CSP 完整浏览器流程 | 2 项通过 | `runtime/smart-organization/browser-production.log` |
| 320px 触屏待确认内容保存边界 | 1 项通过 | `runtime/smart-organization/browser-boundary.log` |
| 已执行 V66 校验和与 V67 追加迁移保护 | 通过 | `runtime/smart-organization/migration-history.log` |

43 项后端回归包括 `ContentEditingIntegrationTest` 12 项、`ContentOrganizationIntegrationTest` 11 项、`RecordProtectionIntegrationTest` 16 项、`SmartSearchIntegrationTest` 4 项；不是后端全量测试。独立 MySQL 对应整理 11 项、搜索 4 项。

## 浏览器覆盖

- 读取测试照片的原始拍摄时间与 GPS，完全相同照片跳过导入；日期和地点须确认后才填入记录。
- 摘要候选可编辑，确认后追加正文；草稿重新打开后发布成功，按地点、ISO 日期及中文日期均可找到记录。
- 真实 Tesseract worker、WASM 与中英文模型识别包含“菜单 / 米饭 / 车票”和英文的测试图片，不使用识别结果替身。
- OCR 内容确认前保持原正文不变；确认后追加正文。取消、损坏图片错误提示及后续重试成功，全程未发现第三方 HTTP 请求。
- 页面 CSP 不开放 WASM 求值；仅同源 OCR worker 允许 `wasm-unsafe-eval`，缺失 OCR 资源返回 404。
- 320px、390px、430px、1440px 检查文档和智能整理区域无横向溢出，摘要确认按钮高度至少 44px，并对四尺寸合成图做过目视检查。
- 320px 触屏实际执行展开、保存、继续写、丢弃和重新生成摘要；未确认的地点、日期、摘要与 OCR 不进入云端草稿，上传照片不保留 EXIF。

OCR 样本为浏览器生成的清晰中英文图片，识别结果不代表复杂实拍、手写体或低清图片的准确率。权限回归包含退圈、屏蔽、隐藏、回收站及原图读取，搜索索引不能替代主记录权限校验。

## 本轮修复

- `frontend/src/components/SmartOrganization.vue`：将文件选择提示移出标签，保持“选择文字照片”的可访问名称准确。
- `frontend/tests/smart-organization.spec.ts`：修正随机测试账号、地点名称定位和仅自己可见时不必出现的确认项；加入真实 OCR、构建产物 CSP 与触屏保存边界验收。
- `backend/src/main/java/cn/between/content/PostSearchIndex.java`：日期字符串转换明确使用 `CHAR(10)`，避免 H2 默认长度截断；H2 与 MySQL 均验证日期搜索。
- `backend/src/main/java/cn/between/preservation/AccountArchiveService.java`：明确使用 `java.sql.Timestamp`，解除编译歧义。
- `backend/src/main/resources/db/mysql/V96__long_term_preservation.sql`：补齐当前账号过滤器依赖的长期保存表，UTC 时间采用 `DATETIME(6)`；未关闭权限过滤器规避缺表。
- `scripts/run-smart-organization-e2e.mjs`、`scripts/serve-smart-organization-preview.mjs`、`scripts/test-smart-organization-mysql.mjs`：提供独立内存后端、构建产物与 CSP 入口、独立 MySQL 固定源码验证。测试 JAR 采用独立副本；临时容器和随机凭据已清理。

此前迁移版本重复来自旧 `backend/target` 残留；清理编译产物后解决，未改写已执行迁移历史。工作区同时存在其他任务改动，本记录仅为上述功能和命令提供验收结论。

## 复现命令

在 `frontend` 目录运行：

```powershell
npm test
npm run typecheck
npm run build -- --stage-only
node node_modules/@playwright/test/cli.js test --config playwright.smart-organization.config.ts
```

浏览器测试前需在 `backend` 目录完成 JAR 打包；Java 使用本机 Java 21：

```powershell
./mvnw.cmd -o -B -q -DskipTests package
./mvnw.cmd -o -B -q '-Dtest=SmartSearchIntegrationTest,ContentOrganizationIntegrationTest,ContentEditingIntegrationTest,RecordProtectionIntegrationTest' test
```

验证构建产物时，在 `frontend` 目录设置 `SMART_ORGANIZATION_FRONTEND_DIR` 为暂存构建输出的 `dist` 路径（相对工作区根目录），再运行同一 Playwright 命令。设置 `SMART_ORGANIZATION_CAPTURE=true` 可保存四尺寸截图；查看图片应遵循项目次数上限。

在工作区根目录运行独立 MySQL 验证，需 Docker 与 Java 21：

```powershell
node scripts/test-smart-organization-mysql.mjs
```

脚本复用本机 `mysql` 容器的镜像标识，另起临时容器并绑定 `127.0.0.1:13481`；不连接原容器中的业务数据库。固定源码副本与报告放在 `runtime/smart-organization`，目录、日志与临时构建均由 Git 忽略。
