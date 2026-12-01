# 圈子足迹地图

## 产品与交互

圈子页新增「足迹地图」，用地图与地点列表回看我们一起去过哪里。地点由成员手动填写，可先查找一座城市再在地图上调整，不从照片、浏览器定位或历史记录中自动采集。地图使用随前端提供的离线海岸线和城市名称数据，不向第三方发送圈内位置或搜索词。

- 每次足迹包含标题、故事、地点名称、位置精度、坐标、可选发生日期，可关联同圈现有日常 / 共同回忆或小活动。关联仅用于跳回原记录，不修改原记录的位置字段。
- 同一精度、规范化名称和模糊化坐标相同的地点聚合，按发生日期回看不同时间的故事，未注明日期单独标识。
- 旅行路线选择 2–50 次足迹，显式调整先后顺序，地图连线与文字行程共用同一顺序；连线表示回顾顺序，不表示导航或实际道路。
- 精度为 CITY（城市）、AREA（区域）、PLACE（具体地点）。城市坐标按 1° 网格取整，区域按 0.1°，具体地点按 0.00001°。后端写入前处理精度，数据库、响应和幂等指纹均不保留原始精确坐标。名称由用户按所选精度填写，不反查地址。
- 足迹和路线支持编辑、删除；编辑 / 删除带 revision，冲突提示刷新。创建 requestKey 支持重试，表单变化生成新请求号。
- 空态、加载失败重试、归档只读、手机布局和键盘操作均需覆盖。每圈上限 500 次足迹、100 条路线，地图完整读取已获授权的足迹，不隐式截断。

## 权限

所有接口要求登录和当前圈子成员资格。读取先检查成员，屏蔽任一方向均隐藏对方创建的足迹 / 路线。关联记录要求 visibility=CIRCLE、同圈、未删除、未审核隐藏、作者未屏蔽；关联活动同圈且创建者未屏蔽。原关联不可读时整条足迹隐藏，统计、聚合与路线使用相同过滤。路线含不可读足迹时整条路线隐藏，不泄露其标题、编号或缺失站点。

写入先锁圈子行再复核成员和 ACTIVE 状态，足迹 / 路线创建者与圈主 / 管理员可编辑删除，普通圈友不可改他人内容。关联和路线成员在服务端逐项校验，不接受跨圈编号。退圈后立即失去全部读取与操作资格；归档仅允许回看。删除足迹清除引用它的路线，原始记录、活动、照片保留。

## 接口

基础路径 `/api/circles/{circleId}/footprints`，响应 `Cache-Control: private, no-store`。错误沿用 `{code,message}`，写接口使用现有 Session / CSRF。

| 方法与路径 | 入参 / 结果 |
| --- | --- |
| GET 基础路径 | `{items: FootprintView[], limit:500}`，仅可读足迹 |
| POST 基础路径 | `{content: FootprintInput,requestKey:UUID}` → FootprintView |
| PATCH `/{id}` | `{content: FootprintInput,revision}` → FootprintView |
| DELETE `/{id}?revision=` | 204 |
| GET `/references?kind=post|activity&search=&cursor=` | 可关联记录标题列表，每页 20 条，`{items,nextCursor}` |
| GET `/routes` | RouteView[]，仅完整可读路线 |
| POST `/routes` | `{content: RouteInput,requestKey:UUID}` → RouteView |
| PATCH `/routes/{id}` | `{content: RouteInput,revision}` → RouteView |
| DELETE `/routes/{id}?revision=` | 204 |

FootprintInput：`{title,story,label,precision,latitude,longitude,occurredOn?,postId?,activityId?}`。经纬度使用 WGS84，纬度 -90..90，经度 -180..180；日期可空，非空为 1000–2100 年且不晚于北京时间当天。标题最多 100 字、故事 2000 字、地点名 120 字。

FootprintView：`{id,circleId,creatorId,title,story,label,precision,latitude,longitude,occurredOn,post?,activity?,revision,canManage}`；引用仅返回 `{id,title,kind}`。RouteInput：`{title,description,footprintIds}`，标题 100 字、说明 2000 字、站点不可重复。RouteView：`{id,circleId,title,description,stops:FootprintView[],revision,canManage}`。参考列表游标为正整数 id，返回内容不得包含私密记录。

## 数据与验证

追加 H2 / MySQL `V44__circle_footprints.sql`，独立 footprint、route、route_stop 表，不修改旧迁移或现有业务表。测试与浏览器验证使用 `runtime/footprints-validation-20261126/` 下的快照后端、内存 H2 和独立端口 18091 / 5191。MySQL 验证启动使用内存临时数据目录的独立容器，连接 127.0.0.1:13336 的 zhijian_test_db 和专用 zhijian_test 账号；禁止连接日常或生产数据库。

服务端覆盖成员 / 跨圈 / 屏蔽 / 删除 / 审核隐藏 / 归档权限，精度落库、幂等、并发版本、同地聚合输入与路线顺序；浏览器覆盖手动添加、关联记录、地图标记、同地回看、路线排序、编辑删除、手机布局。前端完整类型检查、构建和后端完整测试须通过。

底图来源：Natural Earth `ne_110m_land` 和 `ne_10m_populated_places`（公共领域），只绘制陆地海岸线及城市标签，不绘制行政边界；数据与许可随资源目录记录。城市查找本地匹配中英文名称，不是街道地址检索或导航。

## 本地验收结果（2026-11-26）

- 前端完整单元测试：48 个文件、293 项通过；`vue-tsc --noEmit` 和独立 Vite 构建通过。
- 后端完整快照 `package`：759 项中实际执行 388 项通过，371 项按 MySQL 条件跳过，0 失败、0 错误；新增 H2 足迹集成测试 13 项通过。
- 独立 MySQL 8.4：足迹集成测试 13 项、并发测试 6 项通过。真实执行 V44；重复创建返回同一编号，并发编辑仅一个成功，路线重排与足迹删除不留下残缺路线；排队写入会在归档或移除成员后被拒绝。临时容器和凭据已清理。
- 最终 V44 后端及固定前端产物的 Chromium 浏览器测试：5 项通过，覆盖城市查找、关联记录和聚会、同地不同日期回看、路线排序持久化、编辑删除、390px 布局、键盘操作、基础无障碍及错误重试。
- 验证记录保留在本地忽略目录 `runtime/footprints-validation-20261126/`，其中 `backend-final.log`、`mysql-footprints.log`、`frontend-tests.log`、`frontend-build.log`、`browser-final.log` 为最终验收依据。未执行远程发布。

日常检查在 `frontend/` 运行 `npx vue-tsc --noEmit`、`npx vitest run`、`npx vite build --outDir ../runtime/footprints-validation-20261126/dist`。后端在独立源码快照运行 `mvnw.cmd -B -q -f <快照目录>/pom.xml package`，将快照相对路径写入 `runtime/footprints-validation-20261126/final-backend-path.txt` 后，在 `frontend/` 运行 `npx playwright test --config playwright.footprints.config.ts`；独立验证服务分别使用 18091 / 5191，测试结束自动停止。

MySQL 检查在项目根目录运行 `node scripts/test-footprints-mysql.mjs`，复用本机 mysql 容器的镜像创建全新临时容器；需要本机 Docker、Java 21、PowerShell 7 和空闲端口 13336。脚本复制当前后端源码再运行测试，随机生成临时凭据并在退出时清理，不读取 `.env.mysql.local`，不连接 3306 的日常数据库。
