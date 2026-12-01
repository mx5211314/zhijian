# 回忆回顾、专题回忆册与个人导出

## 范围与边界

月度 / 年度回顾只从本人有权读取的真实记录与原图生成，不调用外部 AI、不编造事件或日期。按事情发生日期筛选；没有准确日期的记录不进入指定日期回顾。可以选择单个圈子或本人全部可读范围。生成结果为仅本人可见的 DRAFT，册主可以调整标题、封面、章节、文字、图片与顺序；保存或圈内分享都要求本人勾选确认并提交当前 revision。专题册使用同一编辑流程，可以从空册开始。

圈内回忆册固定属于一个圈子；仅该圈子当前成员可以访问。草稿只有册主可读；受邀圈友只能看到邀请说明、自己提交的记录和已正式分享的内容。圈友提交必须引用自己在该圈子的记录，不接受任意他人记录；册主确认后才成为正式条目。提交者可撤回已收录条目。圈子归档后只读。圈内分享不创建公开链接，也不改变原记录范围。

每次读取重新检查圈子成员、双向屏蔽、原记录可见性、源 revision、图片归属及补充授权。源记录修改 / 隐藏 / 删除、退圈、屏蔽、撤回后不继续展示旧摘录；有失效来源时不能确认保存 / 分享。编辑使状态回到 DRAFT，重新确认后才能分享。

已撤回的提交仅保留撤回状态，不再向册主返回提交正文和图片；编辑条目数组不能包含 null，非法请求返回 400。

## API

统一前缀 `/api/memory-books`，登录和 CSRF 沿用项目配置。错误为 `{ code, message }`。

- `GET /`：本人、本人受邀、当前圈内已分享册，最多 100 本。
- `GET /sources?circleId=&from=&to=&search=&cursor=`：本人可用记录，每页 30 条；包含原文、准确日期及主图。
- `POST /`：`{ kind: MONTHLY|YEARLY|TOPIC, circleId?, from?, to?, title, generate }`。生成至多 100 条，超限明确要求缩小范围；TOPIC 可创建空册。
- `GET /{id}`：详情、revision、当前角色、条目、邀请与本人待审核提交。
- `PUT /{id}`：`{ revision, title, description, coverMediaId?, entries: [{ id, title, body, chapter, mediaIds }] }`；数组顺序就是展示顺序，省略的旧条目删除。封面必须来自保留条目的照片。
- `POST /{id}/entries`：`{ revision, postId, sourceRevision }`，只添加本人记录。
- `POST /{id}/confirm`：`{ revision, confirmed: true, share: boolean }`。share 仅允许圈内册；检查全部来源。
- `DELETE /{id}?revision=`：册主删除。
- `POST /{id}/invitations`：`{ revision, userId }`，只能邀请同圈当前圈友；不发送站外消息。
- `POST /{id}/submissions`：`{ postId, sourceRevision }`，受邀者提交自己的同圈记录。
- `POST /{id}/submissions/{submissionId}/decision`：`{ revision, accept }`，册主确认收录或拒绝。
- `DELETE /{id}/submissions/{submissionId}`：提交者撤回；已收录时一并撤销摘录并回到草稿。

## 个人导出与单独授权

`GET /api/personal-export/consents` 列出本人在他人记录下的补充及当前导出授权。`PUT /api/personal-export/consents/{contributionId}` 接收 `{ revision, allowed }`：只有补充原作者可向该主记录作者授权，绑定补充 revision；修改后授权自动失效，随时可以撤回。圈内可见、回忆册收录和公开分享均不等于导出授权。

审查补强：授权列表接收 `cursor`，返回 `{ items, nextCursor }`，每页 30 条，先按权限及已有授权筛选再分页。条目增加 `available`、`canGrant`、`canRevoke`；不可读内容不返回正文，只允许原作者撤回既有授权。删除中的补充、退圈、屏蔽和归档不阻止撤回；已失效的旧授权可清理，也可在当前可写范围内按新 revision 重新授权。导出在候选分页上限前过滤失效 revision，避免遗漏后面的有效授权补充。

`POST /api/personal-export`：`{ circleId?, from?, to?, includeUndated, includeAuthorizedContributions, confirmed }`。必须本人确认；范围按事情发生日期，未注明日期需单独选择。下载 ZIP 包含 UTF-8 records.json、可离线阅读的 records.html、说明文件及 photos/ 原图。默认只包含本人主记录和本人补充，不带他人主文、评论、成员名单或账号安全资料；勾选授权补充后，仅纳入本人所导出主记录下、原作者仍有同圈资格、未屏蔽 / 隐藏、revision 匹配的授权补充及其图片。

导出仍要求当前圈子成员权限；不因作者身份恢复退圈内容。查询与打包在同一只读事务内完成，所有媒体逐张复核。最多 500 条主记录 / 500 条补充，总原始图片上限 64 MiB，每次最多两个全站导出且同账号仅一个；超过边界或缺图明确失败，避免静默漏项。ZIP 不在服务器长期落盘，响应使用 attachment、no-store。HTML 对所有用户文字做转义。

导出圈子使用带明确标签的原生选择框，手机端选项不受底部导航遮挡；切换圈子或时间范围后清除本次下载确认，需要重新核对。

## 数据与并行开发

独立 memorybook 包、独立 DTO / API 客户端 / 页面 / 样式 / 测试；仅路由及个人空间入口为窄幅集成。V25 同步追加 H2 与 MySQL 迁移，避开并行任务已占用的 V20 / V24；不改旧迁移、生产库或运行服务。

## 验收

覆盖草稿生成的真实日期 / 圈子过滤、照片与顺序编辑、版本冲突、本人确认、草稿隔离、跨圈与匿名拒绝、受邀提交和审核 / 撤回、源内容失效、归档只读、导出 ZIP 图片与可读文件、本人补充、授权 / 撤销 / 修订失效、屏蔽与退圈。前端类型检查、构建、单测及浏览器桌面 / 手机流程；后端全量测试使用独立测试数据库。

### 2026-11-26 本次验收结果

- 前端全量单测：41 个文件、239 项全部通过。生产构建包含类型检查，使用 `node scripts/build-frontend.mjs --stage-only` 通过；产物仅暂存，未替换现有网站。
- 后端全量回归：以 10:55 的独立源码副本运行 `./mvnw.cmd -q test`，62 个测试报告共 611 项，实际通过 320 项、条件跳过 291 项，失败和错误均为 0。跳过项不计为通过，也不代表已运行全部 MySQL 专项。
- 回忆册与导出专项：H2 的 10 项通过；10:29 的独立 MySQL 测试报告中 10 项通过、无跳过。该专项覆盖真实图片 ZIP、内容修订失效、导出授权撤回、退圈、屏蔽和权限隔离；对应模块源码与本次全量回归副本一致。MySqlMemoryBookTest 已加入 `scripts/test-mysql.ps1`。
- 浏览器：固定生产构建配合独立本地测试服务，2 项全部通过。覆盖从个人空间进入、月度草稿生成与编辑、预览和本人确认、圈友邀请 / 提交 / 册主收录、手机 ZIP 下载、年度空范围拒绝、空白专题册，以及改变范围后重新确认。对 320 / 390 / 1280 宽度检查无横向溢出；本次人工查看两张手机截图完成布局检查。

浏览器专项默认继承项目的独立 E2E 服务配置：`npx playwright test --config playwright.memory-books.config.ts`。验收已有固定构建服务时，在当前进程设置 `BETWEEN_MEMORYBOOKS_BASE_URL` 后执行同一命令。测试会检查 demo 模式，仅创建本地演示数据和站内回忆册邀请，不向真实圈友发送消息。

本次本地证据保存在忽略目录：`runtime/memorybooks-browser.log`、`runtime/memory-books-frontend-test.log`、`runtime/memorybooks-regression/backend-test.log`、`runtime/memorybooks-check/backend/target/surefire-reports/cn.between.MySqlMemoryBookTest.txt`；固定构建位置记录在 `runtime/memorybooks-final-build.json`。未操作生产数据库、部署远程服务或提交凭据 / 运行日志。

### 2026-11-26 11:24 审查补强与复验

- 修复逻辑删除后的补充无法撤回导出授权、不可读授权在管理页消失，以及失效 revision 占满导出候选上限导致遗漏有效补充的问题。撤回只核对补充原作者并与授予操作使用同一主记录锁；新增授权仍须满足当前可写权限和 revision。
- 授权管理改为每页 30 条的游标分页，在分页前筛选权限；不可读内容不返回正文，只保留旧授权撤回入口。已归档圈子不再显示新增授权按钮；失效授权可以撤回或按当前可写 revision 重新授予。前端补测分页失败重试、去重合并、不可读旧授权撤回、初次加载失败重试及卸载后的响应处理。
- 修复圈友撤回已收录提交后，提交列表仍返回正文与图片的问题；现在仅保留 WITHDRAWN 状态。回忆册编辑条目增加非 null 校验，`entries: [null]` 返回 400。
- H2 与真实 MySQL 8.4 专项各 15 项通过，失败、错误和跳过均为 0。修复前新增的 3 项授权测试均失败，撤回后来源隐藏测试也单独复现失败；修复后通过。MySQL 使用项目独立测试库。
- 后端全量复验基于 `runtime/memorybooks-review/backend` 的独立源码副本：62 份报告，共 629 项，实际通过 329 项、条件跳过 300 项，失败与错误均为 0。首次全量的 1 项通知邮件测试失败，随后单项及全量重跑均通过；未更改该模块来掩盖失败。已用 SHA-256 核对本次变更的 4 个后端实现文件及专项测试与验收副本一致。此结果不代表并行任务后来加入的其他后端代码已经全量验收。
- 前端最终全量单测为 48 个文件、293 项全部通过。`node scripts/build-frontend.mjs --stage-only` 最终通过完整类型检查与生产构建；期间其他在建页面曾阻断类型检查，最终构建时已消除，不再作为遗留阻塞。产物仍只暂存，未替换网站。
- 将最终构建放入独立本地验收服务后，2 项浏览器流程再次全部通过；新增真实接口下 31 条补充的授权分页、授权后修订失效、删除后隐藏正文并撤回授权。继续覆盖回忆册提交和收录、手机 ZIP 下载、改变范围后重新确认及 320 / 390 / 1280 宽度检查；人工查看手机端不可读授权的撤回入口可用。

本轮证据：`runtime/memorybooks-review/final-browser.log`、`final-frontend-test.log`、`final-build.log`、`final-build.json`、`mysql-review.log`、`full-regression-retry.log`，以上文件均位于 `runtime/memorybooks-review/`；测试报告位于其 `backend/target/surefire-reports/`，MySQL 专项报告另保存在其 `full-reports/surefire-reports/`。浏览器截图位于 `runtime/memorybooks-browser/`。仍未部署远程服务、替换线上网站或操作生产数据库。
