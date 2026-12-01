# 浏览记忆验证记录 · 2026-11-27

## 交付范围

- 首页、共同回忆、收藏、回忆时间轴、圈子故事及相册分别记住筛选、搜索、已加载数量与阅读位置；返回或刷新后仍通过原接口重新读取并鉴权。
- 详情先恢复仍存在的正文、共同补充和讨论的展开状态，再恢复容器内阅读位置；显式通知或照片定位优先。
- “那年今天”展示进入时的服务端来源日期；相册返回故事定位主图或具体补充图。
- 退出、账号切换、本地授权变更、快速切换条件和详情背景锁定均有保护；本机状态不保存正文、评论、图片地址。
- 沿用既有后端接口，无本功能新增数据库表或迁移。设计与接口边界见 `docs/BROWSING-MEMORY.md`。

## 主要实现位置

| 文件 | 内容 |
| --- | --- |
| `frontend/src/lib/browsing-memory.ts` | 标签页状态存储、账号授权隔离、过期与容量限制、内容锚点和来源日期 |
| `frontend/src/composables/use-browsing-memory.ts` | 列表重新加载与定位、异步恢复取消、详情锁定期间等待 |
| `frontend/src/composables/use-story-reading-memory.ts` | 详情滚动、长文与讨论展开恢复，以及显式目标优先 |
| `frontend/src/components/DetailText.vue`、`frontend/src/components/PostDetailModal.vue` | 正文展开状态接入与详情定位 |
| `frontend/src/components/PhotoViewer.vue`、`frontend/src/components/CircleAlbum.vue` | 相册条件恢复和照片回到故事定位 |
| `frontend/src/views/FeedView.vue`、`frontend/src/views/MemoryTimelineView.vue`、`frontend/src/views/CircleView.vue` | 各页面接入浏览记忆 |
| `frontend/src/router.ts`、`frontend/src/stores/auth.ts` | 路由滚动协调和账号退出清理 |

以上文件也包含其他并行任务的改动；本记录不将整份文件差异归为浏览记忆功能。

## 已通过检查

### 前端

在 `frontend` 目录执行：

```powershell
npm run typecheck
node node_modules/vitest/vitest.mjs run --maxWorkers=4
npm run build -- --stage-only
```

- 独立类型检查退出码 0。
- 全量单元测试：95 个测试文件、611 项全部通过。新增的详情恢复测试覆盖展开状态过滤、通知目标优先及账号授权变化后的迟到恢复。
- 最终候选构建退出码 0，完成 TypeScript 检查、Vite 打包和发布资产校验；使用 `--stage-only`，未替换 `frontend/dist`。
- 候选产物：`runtime/frontend-builds/2026-11-27T03-25-16.989Z-63d71fe2-ef91-4cd2-afe6-1764ebf65f45/dist`。

### 后端相关回归

使用 Java 21，在全新目录 `runtime/browsing-memory-validation-20261127/backend-final` 创建源码快照，排除构建产物、运行数据、上传和本地环境文件；使用测试配置的 H2 内存数据库。执行：

```powershell
.\mvnw.cmd -o -B '-Dtest=MemoryTimelineIntegrationTest,CirclePhotoIntegrationTest,ContentOrganizationIntegrationTest,MediaAccessProtectionIntegrationTest,ListPaginationIntegrationTest,NotificationNavigationIntegrationTest' test
```

| 测试类 | 通过数量 |
| --- | ---: |
| `MemoryTimelineIntegrationTest` | 7 |
| `CirclePhotoIntegrationTest` | 11 |
| `ContentOrganizationIntegrationTest` | 11 |
| `MediaAccessProtectionIntegrationTest` | 16 |
| `ListPaginationIntegrationTest` | 5 |
| `NotificationNavigationIntegrationTest` | 7 |
| 合计 | 57 |

结果为 `BUILD SUCCESS`：57 项、零失败、零错误、零跳过。覆盖时间轴、相册、内容组织、分页、媒体权限和既有通知定位。此结果是相关回归通过，不代表最新全量后端回归全部通过，也不代表 MySQL 或生产环境验收。

### 浏览器

使用 Chrome、单 worker，运行 `frontend/tests/browsing-memory.spec.ts`。执行：

```powershell
$env:BETWEEN_BROWSING_REUSE_SERVER='true'
node node_modules/@playwright/test/cli.js test --config playwright.browsing-memory.config.ts
```

最终结果：4 项全部通过，命令退出码 0。

1. 时间轴筛选、多页内容、浏览器返回和刷新后的原位置恢复。
2. 那年今天显示实际来源日期，关闭后不串到其他故事。
3. 相册保留筛选，返回故事精确定位主图与补充图。
4. 长正文展开后关闭、重开恢复全文与详情阅读位置，退出清除浏览记忆。

浏览器使用端口 5191 的当前前端源码和端口 18091 的既有隔离后端构建，后端数据存于临时 H2 内存库；浏览器结果不能代替上面的最新后端源码集成测试。测试选择器已兼容“日期待补”按钮附带数量的可访问名称。

## 复测过程中的问题与限制

- 较早的全量后端检查曾有 17 项失败或错误，涉及并行修改的成员管理接口、通知测试数据和迁移版本断言；未据相关 57 项通过宣称这些全量失败全部解决。
- 反复增量复制的验证副本曾同时残留旧 `V68` 与新 `V79` 成员审计迁移，导致重复建表。最终验证改用全新目录，不删除或修复开发数据库历史。
- 并行写入曾短暂造成账号安全浏览器测试语法错误、Vue 模板重复属性；其后最终候选构建已成功。
- 详情定位单元测试补齐 DOM 桩的 `hasAttribute`，与新增的减少动画偏好读取保持一致；未为通过测试而改动该偏好的业务逻辑。
- 未执行远程部署、开发数据库升级或现有网站产物替换。

## 本地证据

以下均位于被 Git 忽略的 `runtime/browsing-memory-validation-20261127`，不提交运行日志、测试上传或数据库：

- `frontend-unit-complete.log`：95 个文件、611 项单元测试通过。
- `frontend-typecheck-final.log`：独立类型检查。
- `frontend-stage-build-accepted.log`：最终候选构建与资产校验通过。
- `backend-final-browsing-regression.log`：相关后端回归 57 项通过。
- `backend-final/target/surefire-reports`：对应 JUnit XML 报告。
- `browser-complete.log`：浏览器 4 项通过。

## 重启后实际服务验证 · 2026-11-27 13:20

用户重启服务后，直接验证当前运行服务，未启动隔离后端、重新发布构建或重启用户服务。浏览器使用 Playwright 创建的独立无痕上下文，不读取用户现有浏览器会话。

- 当前静态构建：`runtime/frontend-builds/2026-11-27T05-03-54.680Z-14a019e0-22c5-40a1-8f38-06a249395b74/dist`，构建时间为北京时间 2026-11-27 13:04:23。
- 后端 `18082`、开发前端 `5173`、静态入口 `3000` 和公网域名的就绪探针均返回 HTTP 200、`UP`。
- 本机静态入口与公网首页内容完全一致；公网首页引用的 17 个入口资源逐一返回 HTTP 200。
- 在本机静态入口 `http://127.0.0.1:3000` 上，对重启后的实际后端执行四条既有浏览记忆用例，最终 `4 passed (1.2m)`，命令退出码 0。覆盖时间轴分页、筛选、返回和刷新恢复，来源日期，相册主图和补充图定位，长正文关闭重开后的展开和阅读位置，以及退出清理；包括相册 390 像素宽度的横向溢出断言。
- 最终四条用例均无页面未捕获异常和服务端 5xx 响应。
- 本次另执行 `browsing-memory`、`use-browsing-memory`、`use-story-reading-memory` 和 `post-detail` 四个单元测试文件，19 项全部通过。未将此前 611 项或后端 57 项记为本轮重新执行。
- 匿名访问 `/api/memories`、`/api/posts`、`/api/circles/1/photos` 均返回 401。

### 中间失败及验证边界

最初通过公网域名运行浏览器用例时，Chrome 在页面导航阶段报 `net::ERR_BLOCKED_BY_CLIENT`，尚未进入功能断言；保留该失败，不宣称公网浏览器端到端验证通过。公网 HTTP 探针、首页及资源检查通过，功能回归改用与公网相同构建、相同后端的本机静态入口。未修改浏览器安全设置。

本机第一轮前三条通过，第四条在注册专用账号时被 429 注册限流拦截；该次未创建账号或正文数据。最终使用本任务已创建的专用测试账号登录，完整重跑四条通过，未调整限流规则。

### 测试数据和运行状态

三轮测试均只操作本任务创建的数据。共 53 条测试故事通过删除和回收站永久清理接口成功清理，6 个测试圈子已归档；清理记录无错误。保留 7 个无测试故事的专用测试账号和归档圈子记录，未直接修改数据库。最终浏览器上下文已关闭，用户重启的服务保持运行。

证据目录为 `runtime/browsing-restart-2026-11-27T05-10-11-898Z`：`browser-accepted.log`、`results-accepted.json` 为最终通过记录，`browser.log` 保留公网导航失败，`browser-local.log` 保留注册限流失败，`service-entry-checks.json` 和 `public-assets.json` 记录入口及资源检查。临时配置和测试副本位于被忽略的 `frontend/test-results/browsing-restart-2026-11-27T05-10-11-898Z`，未改动业务源代码。
