# 记录排序

更新日期：2026-11-27。

## 交互与规则

- 首页动态、共同回忆和圈子记录提供同一组排序选项，默认“最新发布”。收藏页保留现有收藏时间排序。
- 最新发布：发布时间倒序，相同时间按记录 ID 倒序。
- 事情发生时间：明确的发生日期倒序；只有模糊时间或未填写日期的记录排在最后，并按发布时间倒序。
- 最近互动：取记录发布、当前可见评论、共同补充、点赞中的最近时间。编辑、收藏、隐藏/删除的互动及双向屏蔽用户的互动不影响排序。
- 有照片优先：主记录或可见共同补充有照片的记录优先，同组按最新发布排列；保留纯文字记录，与“只看有照片”筛选相互独立。
- 我参与过的共同回忆：仅显示自己发起或有未删除、未隐藏补充的共同回忆，按最新发布排列。仅点赞、收藏或评论不算共同创作参与。
- 排序与圈子、作者、发布时间、关键词、类型、照片筛选取交集；切换排序从第一页加载，取消旧请求，旧响应不得覆盖新结果。无参与结果应解释原因并提供返回全部记录入口。
- 圈内置顶仍在独立置顶区展示，不改变普通记录区排序。

## 接口

继续使用 `GET /api/posts`。`sort` 支持 `newest`、`oldest`、`occurred`、`recentInteraction`、`photosFirst`、`participated`、`savedNewest`、`savedOldest`。最后两项仅用于 `scope=saved`，其他筛选保持现有契约。

响应保留 `{items, nextCursor}`，增加可选 `nextSortCursor`；请求增加可选 `sortCursor`。新版客户端翻页同时原样回传两种游标；非收藏时间排序使用复合游标保存排序键快照，最后记录被删除、失权或互动改变后仍可继续翻页。游标绑定当前用户、排序和筛选，混用返回 400。原数字 `cursor` 保持兼容，旧客户端可通过仍可读的锚点继续分页，锚点已失效时返回 400 并提示重新加载。

排序和分页均在数据库执行，一页最多 12 条；相同排序键以 ID 兜底。不使用当前页的客户端重排，不把游标当作权限凭据。每次请求先应用既有圈子成员、私密内容、审核、删除与双向屏蔽规则，照片和互动子查询沿用相同可见性。

游标中的日期与时间直接读取数据库的文本值，避免 JDBC 将 MySQL `TIMESTAMP` 转为本机时区后改变下一页边界。缺失发生日期由独立标记决定排在最后，内部日期占位使用 1970-01-01，避免古早日期在驱动历法转换时失真。

## 验证

覆盖五种模式、相同排序键跨页、照片补充、缺失日期、仅评论/点赞不算参与、失权/删除/屏蔽/隐藏不泄露、非法及混用游标、锚点删除后翻页，以及切换排序时的旧响应竞态。前端执行单元测试和生产候选构建；后端使用独立源码快照和测试数据库，避免并行构建污染共用产物。

浏览器验收使用独立端口和内存数据库，核对首页五种选择的实际请求与显示顺序、共同回忆及圈子记录入口、手机菜单边界、参与结果为空的返回入口，以及翻页时复合游标的原样回传。验证脚本从已验证的后端测试产物启动，不借用正在使用的网站服务或数据库。

全量分页回归中的圈子整理夹具按现有接口契约仅提交正常圈子，归档后排除已归档项；仍保留旧游标继续翻页、归档边界和跨用户隔离断言，不改变生产权限规则。圈子记录失权时同步清空数字与复合游标。

### 2026-11-27 验收结果

- 前端 `npm run typecheck` 通过；最终 `npm run test -- --maxWorkers=2` 为 96 个文件、615 项全部通过。默认并发的首次全量运行曾有一项启动测试超过 5 秒，限制并发后两次全量运行均通过，未改动该测试或放宽超时。
- `node scripts/build-frontend.mjs --stage-only` 通过，完成类型检查、Vite 生产打包与资源完整性校验。普通构建首次在本地发布阶段因现有资源文件占用出现 `EPERM`，因此使用已有候选构建模式；未重试切换正在使用的网站入口。
- 后端最终全量使用固定源码 `runtime/record-sorting-validation-20261127/backend-current`：136 个测试套件、1,350 项，实际执行 708 项通过、642 项条件跳过，失败 0、错误 0；不能把跳过项算作通过。`RecordSortingIntegrationTest` 的 9 项和分页回归的 5 项均执行通过。日志为 `backend-current-final.log`，报告位于该快照的 `target/surefire-reports`。
- MySQL 8.4 临时容器验证 25 项全部执行通过，其中 `MySqlRecordSortingTest` 9 项、`MySqlContentOrganizationTest` 11 项、个人搜索与并发测试 5 项。日志为 `runtime/record-sorting-validation-20261127/mysql-current-final.log`；测试容器及临时凭据已清理。
- Chromium 最终 3 条流程全部通过，验证首页五种排序的实际结果、共同回忆和圈子两种记录入口、375px 手机菜单、空参与结果返回、15 条记录跨页无重复及切换排序清空游标；日志为 `e2e-current-final.log`。桌面与手机截图各检查一次。
- 最终核对排序相关 4 个后端生产文件、2 个专项测试和分页测试与验证快照完全一致。共享工作区仍有其他并行任务，以上全量统计只证明已固定的源码快照；不据此声称并行任务之后的所有修改都已验证。
- 本次未部署远程服务，未修改开发数据库或生产数据库；新排序复用现有数据表，不新增数据库迁移。

### 重启后实际服务验证（2026-11-27）

- 13:34 对当前服务执行只读业务验收，64 项检查全部通过。后端 `18082`、开发入口 `5173`、实际构建入口 `3000` 的存活与就绪探针均为 200；运行日志显示使用现有 MySQL。
- 当前运行包包含 `PostOrdering`、`PostOrdering$Paging`、`PostOrdering$Key`，三个 class 的 SHA-256 均与前述已验证快照一致。
- 在实际构建入口用项目内置开发账号登录，实测首页五种排序、共同回忆页、圈子记录页、参与为空和返回全部记录。375×812 手机视口的排序菜单有 5 项，菜单整体位于视口内，无横向溢出。读取浏览器控制台时未发现 error。
- 运行中 API 核对发布时间、发生日期缺失、照片优先保留纯文字、本人发起或补充的参与条件；验证 `newest`、`occurred`、`photosFirst`、`participated` 的数字与复合游标锚点续读结果一致。非法、混用排序/筛选、锚点不匹配、跨账号游标返回 400；未登录返回 401；五种排序下非成员圈子均拒绝访问。
- `http://xin521.zh.kg/` 的构建版本接口及认证配置接口均返回 200，构建版本与本机入口一致，构建时间为 13:04:23。当前既有隧道按项目配置使用 HTTP；HTTPS 握手未通过，不计入本次通过范围。
- 示例账号仅有 5 条可见记录，没有满页游标；本次没有为验收向真实圈子插入数据。满页翻页、锚点删除和失权变更等场景仍以上述独立数据库专项为依据。浏览器中遇到其他验收任务切换共享会话后，改用 `localhost` 独立站点会话完成剩余检查。
- 验收只新增忽略目录内的脚本和结果，业务操作仅登录/退出与读取，不创建或修改记录、圈子及成员权限。API 验收会话已退出。结果：`runtime/record-sorting-validation-20261127/restart-live-result.json`；复现：`node runtime/record-sorting-validation-20261127/restart-readonly.mjs`。

### 复现命令

从项目根目录执行，使用 Java 21。存在并行构建时应继续指定独立快照路径，避免污染共用 `target`。

```powershell
$env:JAVA_HOME = 'C:/Users/49084/.jdks/jdk-21.0.13+9'
$env:Path = "$env:JAVA_HOME/bin;$env:Path"
& ./backend/mvnw.cmd -B -q -f runtime/record-sorting-validation-20261127/backend-current/pom.xml test
npm --prefix frontend run test -- --maxWorkers=2
node scripts/build-frontend.mjs --stage-only

$env:BETWEEN_SEARCH_BACKEND_SOURCE = 'runtime/record-sorting-validation-20261127/backend-current'
node scripts/test-search-experience-mysql.mjs

$env:BETWEEN_SORTING_BACKEND_SOURCE = 'runtime/record-sorting-validation-20261127/backend-current'
Push-Location frontend
try { node node_modules/@playwright/test/cli.js test --config playwright.record-sorting.config.ts }
finally { Pop-Location }
```

浏览器服务使用 `18967`、`5397` 端口，MySQL 脚本使用 `13474` 端口；占用时应选择其他独立端口，不结束无关服务。
