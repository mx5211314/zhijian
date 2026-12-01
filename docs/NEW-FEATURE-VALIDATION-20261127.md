# 重启后新增功能验证（2026-11-27）

## 范围与方法

- 读取重启后的本机前后端健康状态及启动迁移日志，业务写入仅在新建隔离 H2 或一次性 MySQL 中进行。
- 固定本轮源码快照，补验上一轮未覆盖的 18 个浏览器测试文件：易用设置、账号安全、撤销、浏览位置、圈子首页与整理、删除保护、自动保存、错误反馈、图片加载、通知分类/合并/跳转、详情、发布流程/预检、搜索及触摸。
- 对快照重新执行前端全量单测、类型检查和构建、后端全量测试，并补充真实 MySQL 的新增功能和权限测试。
- 为 V67 → 当前迁移链增加带已有数据的 H2/MySQL 回归：保留历史版本及数据，核对新字段默认值、新表的外键和审计约束。测试不得修复历史校验和或清空已有数据库。
- 本轮验证不调整业务接口和权限；如发现真实缺陷，先记录再做最小修复，并针对复测。
- 测试报告、源码哈希及运行状态保留在忽略的 `runtime/`；不部署、不替换网站、不读取真实邮件凭据、不向外部发信。

## 执行结果

本轮验证已完成。固定快照的 18 组、81 项浏览器用例最终全部通过，无跳过、无重试通过项；首次失败与中间复跑结果均保留。当前工作区另外完成了全量前端单测、类型检查及构建。

### 汇总

| 检查 | 实际结果 | 证据（相对于工作区根目录） |
| --- | --- | --- |
| 固定快照前端单测 | 96 个文件、615 项通过 | `runtime/new-features-20261127-r2/frontend-unit-results.json` |
| 固定快照前端类型检查及构建 | 通过，只生成暂存产物 | `runtime/new-features-20261127-r2/frontend-build.log` |
| 当前工作区前端单测 | 96 个文件、617 项通过 | `runtime/new-features-20261127-r2/current-frontend-unit-results.json` |
| 当前工作区前端类型检查及构建 | 通过，只生成暂存产物；最终测试脚本修订后再次类型检查通过 | `runtime/new-features-20261127-r2/current-frontend-build.log`、`final-typecheck-status.json` |
| 后端全量测试及打包 | 1,352 项中实际执行 709 项通过，643 项按环境条件跳过；失败与错误均为 0 | `runtime/new-features-20261127-r2/backend-full.log` |
| 真实 MySQL 功能、权限及并发回归 | 647 项通过，无跳过 | `runtime/new-features-20261127-r2/mysql-full.log` |
| 真实 MySQL 运维、备份及隔离恢复 | 11 项通过，无跳过 | `runtime/new-features-20261127-r2/mysql-operations.log` |
| V67 → V79 带数据迁移 | H2、MySQL 两项均通过 | `runtime/new-features-20261127-r2/mysql-upgrade.log` |
| Node 维护脚本测试 | 24 项通过 | `runtime/new-features-20261127-r2/scripts-unit.log` |
| PowerShell 维护脚本测试 | 5 个测试脚本通过 | `runtime/new-features-20261127-r2/powershell-results.json` |
| 权限矩阵脚本兼容性 | UTF-8 BOM 为 `EF-BB-BF`，Windows PowerShell 5.1 语法解析通过 | `scripts/test-permission-matrix.ps1` |
| 浏览器回归 | 18 组、81 项通过，失败、跳过、flaky 均为 0 | `runtime/new-features-20261127-r2/summary.json`、`browser/*/results.json` |
| 本机只读健康及匿名权限检查 | 前端 5173、后端 18082 共 12 项检查通过 | `runtime/new-features-20261127-r2/live-readonly.json` |

后端默认测试中的 643 项跳过均因未设置 `BETWEEN_MYSQL_TEST`，不算通过；真实 MySQL 回归在独立容器中另行启用。各轮报告包括重复覆盖，不把上述数字相加为去重后的测试总数。真实 MySQL 功能批次的 XML 目录保留了上一轮迁移报告，汇总已按 `MySql*` 测试类过滤，功能批次以 Maven 本轮输出的 647 项为准。

### 浏览器明细

| 测试组 | 通过项数 |
| --- | ---: |
| 易用设置与键盘操作 `accessibility` | 8 |
| 登录限流及邮箱更换 `account-security-hardening` | 2 |
| 操作撤销 `action-undo` | 5 |
| 浏览位置记忆 `browsing-memory` | 4 |
| 圈子首页层级 `circle-home-hierarchy` | 7 |
| 圈子整理、排序及归档 `circle-organization` | 4 |
| 删除保护与回收站 `deletion-protection` | 2 |
| 草稿自动保存、离线恢复与冲突 `draft-autosave` | 4 |
| 错误提示与安全重试 `error-feedback` | 7 |
| 图片加载 `image-loading` | 3 |
| 通知分类 `notification-categories` | 4 |
| 通知合并 `notification-grouping` | 2 |
| 通知定位、已读及返回状态 `notification-navigation` | 6 |
| 记录详情、无障碍与列表保持 `post-detail` | 5 |
| 发布、照片排序及慢上传 `publish-flow` | 4 |
| 发布前检查 `publish-preflight` | 5 |
| 搜索体验 `search-experience` | 3 |
| 触摸手势、刷新及窄屏操作区 `touch-gestures` | 6 |
| **合计** | **81** |

浏览器连接固定快照打包出的隔离 H2 后端，业务数据不写入正在使用的开发库。16 组使用固定生产构建；图片加载与触摸测试需要源码模块或测试 HTML，使用同一快照的 Vite 开发模式，不能把这两组描述为生产构建验证。邮箱更换使用本地测试 SMTP，不向外部收件人发信。

### 发现的问题与本轮修订

- `backend/src/test/java/cn/between/NewFeaturesMigrationTest.java`：新增带已有成员、待审批申请及正文的迁移回归，检查原数据、历史校验和、新字段默认值、外键及审计动作约束。仅允许全新隔离数据库。
- `scripts/test-permission-matrix.ps1`：仅补 UTF-8 BOM，修复 Windows PowerShell 5.1 对中文脚本的解析；没有改变权限矩阵规则。
- `frontend/tests/account-security-hardening.spec.ts`：将限流提示断言限定在登录表单，避免与应用状态提示冲突。
- `frontend/tests/action-undo.spec.ts`：将撤销失败提示断言限定在可撤销操作区域。
- `frontend/tests/error-feedback.spec.ts`：按现有成员管理接口返回结构补齐测试桩；按当前成员分类、必填操作原因与二次确认流程执行，继续断言写入只发生一次、失败后仅重试读取。
- `frontend/tests/post-detail.spec.ts`：对齐现有目标失效文案；区分圈子首页手动翻页与动态首页自动加载，等待记录增加后再检查详情关闭后的列表、分页和滚动位置。
- 忽略目录中的本轮浏览器运行器：允许 Service Worker，避免测试配置人为制造离线准备错误和遮挡；触摸 HTML 测试改用快照开发服务；仅处理本轮浏览器已经发起退出的进程。没有用强制点击跳过页面遮挡断言。

上述浏览器修订均修复测试配置或适配当前既有界面/接口，本轮没有改动业务源码、放宽圈子权限或修改生产配置。首次失败结果在 `runtime/new-features-20261127-r2/browser-first-pass/`，详情和错误反馈的中间复跑结果在同级 `browser-second-pass-*`；最终结果在 `browser/`。

### 数据库及本机服务

- 已读取的本机重启日志显示开发库原版本为 V67，依次应用 V73、V74、V78、V79，最终为 V79，共 4 个现有迁移；V67 → V79 表示版本区间，不表示存在 12 个连续迁移文件。本轮没有再次执行开发库迁移、清库或 Flyway repair。
- 独立 H2/MySQL 带数据升级均保留原圈主、待审申请、标题和正文；原迁移校验和未变，新表外键及审计动作约束生效。
- 14:03 的只读复查中，两个本机端口健康及鉴权配置接口返回 200；匿名访问圈子、个人最近搜索、通知分组、通知未读接口均返回 401。该检查只证明这些匿名访问被拒绝，成员间隔离由相应后端/MySQL 测试覆盖。
- 临时 MySQL 容器及凭据文件已清理；本轮测试 API、前端及测试邮箱端口已释放。原有 `mysql`、`redis` 容器及网站服务保留。未部署远程服务、未替换当前网站、未发送外部邮件或邀请。

### 快照与当前工作区的验证边界

源码快照固定于 2026-11-27 13:14（Asia/Shanghai）。后端源码在本轮期间与该快照一致；浏览器主要针对快照产品代码执行，相关测试脚本修订后复制到隔离快照复跑。

并行工作期间，当前工作区以下前端文件发生后续变动：

- `frontend/src/components/ActivityEditorModal.vue`
- `frontend/src/components/ComposerModal.test.ts`
- `frontend/src/components/NotificationCategoryRead.vue`
- `frontend/src/components/PublicActivityEditor.vue`
- `frontend/src/composables/use-publish-preflight.ts`
- `frontend/src/style.css`
- `frontend/src/styles/accessibility.css`
- `frontend/src/styles/content-organization.css`
- `frontend/src/views/DraftsView.vue`

为覆盖当前工作区，13:52–13:54 重新执行前端全量单测、类型检查和暂存构建，617 项单测及构建通过，检查窗口内源码哈希无变化；最终测试脚本修订后，14:01 再次类型检查通过。后续产品改动没有重跑本报告全部 81 项浏览器用例，因此不能把固定快照结果等同于当前工作区或当前运行网站的全量浏览器验收。完整差异及检查哈希见 `runtime/new-features-20261127-r2/source-drift.json`、`current-source-before.json`、`current-source-after.json`、`current-source-during-checks.json`。

本轮未覆盖真实手机安装与系统键盘、真实邮件服务投递、远程部署环境、生产流量及生产数据验收；没有将这些项目记为通过。
