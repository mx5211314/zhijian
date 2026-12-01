# 内容整理与查找

更新日期：2026-11-26。

## 搜索与筛选

- 动态、共同回忆、个人收藏共用 `GET /api/posts`，条件之间取交集。
- 保留 `circleId`、`kind=NOTE|MEMORY`、`search`、`scope=mine|saved`、`photosOnly`、`cursor`；增加 `authorId`、`fromDate`、`toDate`、`folderId`、`sort`。
- 日期使用 `YYYY-MM-DD`，按北京时间的发布时间筛选，开始日和结束日均包含；开始日期不得晚于结束日期。
- `search` 最多 100 字，按字面匹配标题和正文，`%`、`_` 不作为通配符；结果以文本节点和 `<mark>` 高亮，不插入 HTML。
- `photosOnly=true` 包括主记录或当前用户可读补充里的照片，隐藏、屏蔽和失权照片不能参与筛选。
- `GET /api/posts/authors?circleId=` 只返回当前可读记录的作者 `{id, displayName}`，用于作者筛选。
- `sort=newest|oldest|savedNewest|savedOldest`；默认按发布先后倒序，收藏支持按收藏先后或发布先后排序。游标使用所选顺序的记录主键或收藏关系主键。
- 筛选改变立即清空旧结果和游标；旧请求不得覆盖新结果。
- 刷新或分页期间完成的取消收藏、移动和删除，应覆盖同次读取的旧快照；保留该页其余结果和下一页游标。
- 单次列表查询、收藏状态和下一页游标使用同一数据库快照，避免并发取消收藏导致游标缺失或空指针。

## 个人收藏夹

- `GET /api/bookmark-folders` 返回本人收藏夹 `{id, name, createdAt}`；`POST` 创建、`PATCH /{id}` 重命名，均接收 `{name}`，名称去除首尾空白后为 1–40 字，个人名称唯一，最多 50 个。
- `DELETE /api/bookmark-folders/{id}` 删除收藏夹，将其中收藏移回默认收藏，不删除原记录或收藏关系。
- `PUT /api/posts/{id}/bookmark` 保留 `{active}` 兼容现有收藏操作，新收藏进入默认收藏。
- 同账号的收藏、取消、移动及收藏夹管理使用同一账号锁串行；重复收藏保持同一条关系、原收藏时间和归属，等待锁后读取最新状态。
- `PUT /api/posts/{id}/bookmark-folder` 接收 `{folderId: number|null}`，移动已有收藏，`null` 表示默认收藏。只允许移动本人已收藏且仍可读的记录。
- `GET /api/posts?scope=saved&folderId=0` 查询默认收藏；正整数查询本人指定收藏夹；省略查询全部收藏。
- `PostView` 增加可空的 `bookmarkFolderId`。收藏夹归属检查和原记录读权限必须同时成立；退圈、移除成员、屏蔽、审核隐藏、删除后，收藏列表、筛选、详情和媒体均不能继续提供内容。
- 不暴露不可读收藏的数量、摘要或附件；收藏夹名称仅本人可读。

## 照片整理

- `mediaIds` 的数组顺序即展示顺序；发布、编辑、草稿保存和共同补充均保留这一顺序。
- 上述写入接口增加可选 `mediaCaptions: Record<mediaId, string>`，最多 6 项，每张说明最多 300 字。键必须属于本次 `mediaIds`，不允许修改其他上传者或其他记录的照片。省略字段保持已有说明，显式空字符串清除说明。
- `MediaView` 和相册照片增加 `caption`，旧数据说明为空，顺序沿用原上传时间和 ID。
- 编辑器支持拖动排序、触屏拖动和前移/后移按钮；每张照片有说明输入框，顺序与说明参与草稿自动保存。
- 大图打开及切换照片时重新读取原记录，验证权限后展示说明、上传者及所属故事；失败清空上一张照片和说明。
- 数据库使用追加的 V33 迁移，兼容 H2 和 MySQL；开发验证使用独立测试数据库。

## 验证要求

- 服务端覆盖组合筛选、字面搜索、日期边界、排序分页、收藏夹归属、移动/删除及失权后的列表/详情/媒体隔离。
- 覆盖照片排序和说明在草稿、发布、编辑、共同补充中的持久化，以及伪造媒体标识和超长说明拒绝。
- 前端完成单元测试、构建和浏览器流程，检查移动端横向溢出及安全高亮。

## 本地验证记录（2026-11-26）

- 11:35 的后端完整测试及打包通过：共 747 项，388 项通过、359 项因环境条件跳过，无失败或错误；其中 `ContentOrganizationIntegrationTest` 10 项、`OfflineWriteIntegrationTest` 11 项、`BookmarkConcurrencyIntegrationTest` 3 项全部通过。
- 另行启用真实 MySQL 验证：`MySqlContentOrganizationTest` 10 项、`MySqlBookmarkConcurrencyTest` 3 项、`MySqlDatabaseGuardTest` 3 项全部通过，连接独立的 `zhijian_test_db`。本次未执行整个 MySQL 专用套件；新增并发用例已加入 `scripts/test-mysql.ps1`。
- 前端单元测试：47 个文件、286 项全部通过。类型检查与生产构建通过，使用 `node scripts/build-frontend.mjs --stage-only` 生成候选文件，未替换正在使用的网站。
- 浏览器：`cd frontend` 后运行 `npx playwright test --config playwright.content-organization.config.ts`，2 条完整流程通过；使用独立 H2 内存数据库与本地端口 18097 / 5197。本轮通过 `BETWEEN_CONTENT_ORGANIZATION_JAR=runtime/content-review-build/target/zhijian-api.jar` 固定使用包含并发修复的独立构建包；未指定该变量时仍使用 `backend/target/zhijian-api.jar`。
- 桌面流程覆盖组合筛选、日期选择、文本安全高亮、收藏夹新建 / 移动 / 重命名 / 删除、排序切换与刷新后的保留；无严重或关键无障碍问题，无页面脚本错误。
- 375px 手机流程覆盖前移按钮、鼠标拖动和 Chromium 触摸事件、离线保存、草稿恢复、发布、大图切换及清空照片说明；无页面横向溢出。触摸事件由浏览器模拟，未做真机验收。
- 浏览器验证修复了筛选样式仅在时间轴页面加载的问题，公共样式移至 `frontend/src/styles/filter-select.css`；同时修复照片拖动的鼠标 / 触屏事件冲突及收藏按钮的可访问名称。
- 测试脚本保留 UTF-8 BOM；`node --test scripts/tests/powershell-compat.test.mjs` 的编码与 Windows PowerShell 5.1 解析检查均通过。
- 复审新增三类回归：六个请求同时收藏只产生一条关系；等待账号锁的重复收藏读取已提交的收藏夹归属，并保留原关系和时间；收藏列表读到一半时并发取消收藏，仍能返回一致的页面状态及非空下一页游标。旧实现已分别复现唯一约束冲突、过时归属及游标空指针，修复后 H2 与 MySQL 均通过。
- 前端新增三条旧响应覆盖回归，覆盖刷新中取消收藏、分页中移动收藏、刷新中移动和删除；操作结果优先于请求发出时的旧快照，其他记录及下一页游标保持。
- 当前工作区另有模块同时更新，最初遇到迁移版本重复和足迹测试失败；源文件更新后已重新完成上述整库验证。独立构建配置位于 `runtime/content-review-build/pom.xml`，命令为 `./backend/mvnw.cmd -f runtime/content-review-build/pom.xml -B package`，避免共用 `backend/target` 的旧资源影响验证。
- 本轮日志：`runtime/content-review-backend-all-final.log`、`runtime/content-review-mysql.log`、`runtime/content-review-frontend-all.log`、`runtime/content-review-frontend-build.log`、`runtime/content-review-browser.log` 与 `runtime/content-review-powershell.log`。
- 本次未部署远程服务；浏览器截图与运行日志位于被 Git 忽略的 `runtime/`。
