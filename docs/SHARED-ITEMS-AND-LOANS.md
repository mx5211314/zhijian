# 共享物品与借还

## 范围与交互

圈子工具新增“共享物品”。当前圈友登记照片、名称、说明和保管人；登记人为物主，保管人必须是当前圈友。照片可不填，每次最多三张 JPG / PNG，沿用站点图片大小、像素和解码并发限制，存入独立私有目录。

借用人选择借用日、预计归还日并填写说明；物主同意后物品立即保留给该申请，不支持同一物品的多段预约。物主或保管人记录借出和归还交接，可以附照片，交接说明必填。只有收到物品的一方（物主 / 保管人）确认归还后才恢复可借。物主可延长归还日期，保留延期记录。

状态：申请 PENDING → APPROVED → BORROWED → RETURNED；PENDING 可由物主拒绝或申请人撤回，APPROVED 可由物主 / 申请人取消。物品 AVAILABLE / RESERVED / BORROWED 由当前有效借用计算。未结束的借用禁止删除物品、更换保管人。归档圈子只读。

列表、详情、照片、申请、交接和提醒均重新检查当前成员资格、双向屏蔽和所属圈子。详情中的申请仅向物主、保管人及申请本人展示；其他圈友只能看到物品可借状态。物主和保管人退圈后禁止新借用；历史记录仍保留，只有当前圈友有读权限。

## 接口

基础路径 `/api/circles/{circleId}/shared-items`，所有接口登录，写操作需要 CSRF。DTO 不包含邮箱、账号登录名或存储路径。

| 方法 | 路径 | 参数 / 行为 |
| --- | --- | --- |
| GET | 基础路径 | `filter=all/available/mine/borrowed`、`search`、`cursor`，按 id 降序每页 12 条 |
| POST | 基础路径 | multipart：`data` JSON `{name,description,custodianId,requestKey}`，可选重复 `photos` |
| GET | `/{id}` | 物品、本人有权查看的最近 50 次申请与最近 100 条交接 / 延期记录 |
| PATCH | `/{id}` | multipart：`data` JSON `{name,description,custodianId,revision,replacePhotos}`，可选 `photos`；物主修改 |
| DELETE | `/{id}?revision=` | 物主软删除，保留历史；有效借用或待审申请须先结束 |
| POST | `/{id}/loans` | `{startsOn,dueOn,note,requestKey}`，借用日期为北京时间日历日 |
| POST | `/{id}/loans/{loanId}/decision` | `{approved,revision}`，仅物主 |
| POST | `/{id}/loans/{loanId}/cancel` | `{revision}`，申请人或物主 |
| POST | `/{id}/loans/{loanId}/handover` | multipart `data` JSON `{kind:OUT/RETURN,note,revision,requestKey}`，可选 `photos`；物主 / 保管人确认 |
| POST | `/{id}/loans/{loanId}/extend` | `{dueOn,note,revision}`，仅物主，必须晚于原日期 |
| GET | `/{id}/photos/{photoId}` | 每次检查当前圈友 / 屏蔽，交接照还检查申请可见性；private, no-store |
| GET | `/api/shared-item-notices?circleId=` | 本人的最近 50 条当前有权查看提醒 |
| PUT | `/api/shared-item-notices/{id}/read` | 本人标记已读，重新鉴权 |

创建物品、申请、交接使用 UUID `requestKey` 与输入散列，重试不重复创建；同键不同内容 409。修改带 revision，陈旧版本 409。写操作统一按圈子 → 物品 → 借用加锁。照片与元数据同事务，失败清理新增文件，替换的旧文件提交后清理。

站点开启“暂停上传”时，物品登记、修改和交接三个可携带照片的 multipart 接口统一暂停，返回 503 / `SITE_MAINTENANCE`；查看已有物品和照片、提交借用申请、审批、取消及延期仍按原权限开放。只读和暂停访问沿用站点既有维护规则。

## 到期提醒与数据

独立 `shared_item_notice` 记录申请、批准、拒绝、取消、借出、归还、延期和到期提醒，在物品页与通知中心展示。后台每分钟检查已借出的有效借用，北京时间归还当天起生成一轮到期提醒；借用人和物主各一次，以借用 / 接收人 / 日期唯一键防重。延期后旧到期提醒不展示，新日期到期可再提醒；归还后旧到期提醒不展示。当前资格不足 / 被屏蔽 / 圈子归档不投递，不接入真实邮件。

新增 H2 / MySQL `V65__shared_items_and_loans.sql`，五张表：`shared_item`、`shared_item_loan`、`shared_item_handover`、`shared_item_photo`、`shared_item_notice`。日期 DATE，事件时间 UTC DATETIME(6)；独立索引覆盖圈子分页、借用参与者和到期扫描。迁移不改已有版本，不自动更新运行中的数据库。

## 验证要求

后端覆盖完整借还、物主 / 保管人 / 借用人 / 圈外人 / 跨圈权限、退出和屏蔽后的照片 / 通知读取、幂等、版本冲突、重复批准、非法日期、照片格式、到期防重和延期。前端覆盖流程状态与错误恢复，完成类型检查、单元测试和隔离构建，并用浏览器验收桌面 / 手机布局及关键操作。

## 2026-11-26 最终验证记录

以下结果对应本地隔离构建，不代表已部署到远程服务。验证日志、构建产物和测试上传文件保存在已被 Git 忽略的 `runtime/shared-items-validation-20261126/` 内。

| 检查 | 最终结果 |
| --- | --- |
| 完整后端 `verify` 与打包 | `BUILD SUCCESS`；100 个套件共发现 1048 项，实际执行 535 项、跳过 513 项，失败 0、错误 0 |
| 借还 H2 流程与权限 | 18 项全部执行并通过，包含暂停上传的新增回归 |
| 独立 MySQL 借还流程与权限 | 18 项全部执行并通过 |
| 独立 MySQL 并发 | 4 项全部执行并通过，覆盖同时批准、幂等重试、归还与延期竞争、到期提醒去重 |
| 前端全量单元测试 | 63 个文件、384 项全部通过 |
| 前端类型检查 | `vue-tsc --noEmit` 通过 |
| 前端隔离构建 | Vite 构建通过，输出到 `dist-final/` |
| 最终构建浏览器验收 | 3 项全部通过，覆盖登记照片和保管人、编辑 / 筛选 / 刷新 / 移除、两人申请至归还全流程、通知入口，以及 390 × 844 手机布局和表单 |

完整后端默认运行中的 513 项跳过不计为通过；借还 MySQL 的 22 项已通过独立临时数据库另行实际执行。MySQL 验证结束后，临时容器和临时凭据已清理。手机物品区及登记对话框未发现 Axe 的 critical / serious 问题，页面未出现横向溢出；此范围不等同于全站无障碍认证。

最终后端使用新建目录 `runtime/shared-items-validation-20261126/final-backend-183037927/`，复制原始 `pom.xml` 与完整 `src` 后运行，未排除业务模块。此前覆盖复制的旧隔离目录残留已改名迁移，出现重复建表；该次失败不作为最终验证结果。最终浏览器测试明确使用该干净目录的 JAR 与 `dist-final/`。核对借还模块、运维拦截器、相关测试和 V65 迁移共 12 个文件，其隔离副本与工作区文件散列一致。后续代码变更后应重新创建干净副本，避免旧资源混入。

主要结果文件：

- `backend-clean-final-verify.log` 与 `final-backend-183037927/target/surefire-reports/`：完整后端结果。
- `mysql-final-tests.log`：独立 MySQL 18 + 4 项实际执行结果。
- `frontend-final-tests.log`、`frontend-final-typecheck.log`、`frontend-final-build.log`：前端结果。
- `browser-final-tests.log` 与 `browser-results/`：最终构建的浏览器验收结果和手机页面截图。

复现命令（从工作区根目录运行，要求 Java 21、Node.js、前端依赖已安装；MySQL 脚本要求本地 Docker 和名为 `mysql` 的已有容器，使用其镜像启动独立测试容器）：

```powershell
# 完整回归使用已记录的隔离源码；验证新代码时应先创建新的干净副本。
.\backend\mvnw.cmd -f runtime/shared-items-validation-20261126/final-backend-183037927/pom.xml -B "-Dbetween.shared-items.scheduling-enabled=false" verify
node scripts/test-shared-items-mysql.mjs

Push-Location frontend
try {
  node node_modules/vue-tsc/bin/vue-tsc.js --noEmit
  node node_modules/vitest/vitest.mjs run
  node node_modules/vite/bin/vite.js build --outDir ../runtime/shared-items-validation-20261126/dist-final
  $env:SHARED_ITEMS_E2E_BACKEND_DIR = "runtime/shared-items-validation-20261126/final-backend-183037927"
  $env:SHARED_ITEMS_E2E_FRONTEND_DIR = "runtime/shared-items-validation-20261126/dist-final"
  node node_modules/@playwright/test/cli.js test --config playwright.shared-items.config.ts
} finally {
  Pop-Location
}
```
