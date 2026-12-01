# 时间胶囊

## 体验与边界

- 留给自己：仅本人参与；送给圈友：创建者写一份，指定当前圈友到期收取；一起封存：创建者和指定圈友分别封存一份，到期共同阅读。
- 圈内胶囊只对被选中的参与者开放，圈主和管理员没有额外阅读权限。参与资格绑定创建时的成员关系，退圈再加入也不会恢复旧资格。屏蔽创建者后不可访问；屏蔽其他贡献者后不展示其内容。
- 开启日期是北京时间的自然日，从该日 00:00 起可读，必须晚于今天，最多十年后。服务器以 UTC 保存时间；JDBC 直接读取 LocalDate / LocalDateTime，避免 MySQL DATETIME 经 Timestamp 按系统时区二次转换。
- 创建即封存创建者的正文和照片；共同参与者在到期前各封存一次。封存后的内容、参与者、开启日期不可修改。共同胶囊不要求每个人都提交才开启。
- 封存前仅编辑器持有当前输入；封存后作者也无法读取正文或照片。API 只返回标题、参与者、封存状态和日期。到期后逐次鉴权，显示作者、原始封存时间、正文和照片。
- 每份最多 10,000 字、6 张照片，允许只写文字或只放照片；指定圈友最多 20 人。归档圈子保留阅读和到期提醒，禁止创建和追加。
- 照片沿用受保护上传；通过独占的 capsule_entry_id 绑定，普通媒体地址同样检查日期和参与资格，不进入动态、圈子相册、公开分享、回忆册和个人导出。
- 创建、个人封存均带 UUID 幂等键；同一键不同内容返回冲突，超时重试不得重复创建或覆盖已封存内容。
- 共同封存邀请和到期开启采用独立站内通知，唯一约束去重；到期通知不含正文/照片。服务重启后补发，通知读取和已读操作同样校验当前资格。

## 接口

全部接口需要登录，写入需要 CSRF，内容及图片响应禁止缓存。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /api/capsules?filter=ALL/SEALED/OPENED&circleId=&cursor= | 当前参与的胶囊，游标分页，每页 24 条 |
| GET | /api/capsules/recipients?circleId= | 当前可选圈友（排除本人和双向屏蔽） |
| POST | /api/capsules | mode、circleId、recipientIds、title、opensOn、body、mediaIds、requestKey；创建并封存本人内容 |
| GET | /api/capsules/{id} | 摘要和参与者；到期前 entries 为空，且不返回附件标识 |
| POST | /api/capsules/{id}/entries | body、mediaIds、requestKey；共同胶囊参与者一次性封存 |
| GET | /api/capsules/notices | 当前可读站内提醒，最多 80 条 |
| PUT | /api/capsules/notices/read | ids；只标记本人有权读取的已加载提醒 |

## 数据与验证

V42 同步提供 H2 和 MySQL 迁移：time_capsule、capsule_participant、capsule_entry、capsule_notice；媒体加独占外键。胶囊模块位于 capsule，前端使用单独 API/类型/视图/组件/样式，公共页面只增加入口和通知接入，降低并行改动冲突。

集成测试覆盖提前读取正文与图片、作者和管理员越权、圈外和未选中成员、退圈再入、屏蔽、共同封存及到期边界、幂等重试、媒体独占、通知去重和已读权限。前端验证编辑器、日期、重试、请求过期与权限失效清理，并执行构建和真实浏览器验证。浏览器开启态测试用到期响应夹具验证页面呈现；实际 UTC 到期判断、媒体和通知权限由 H2 / MySQL 集成测试验证。

## 本地验收记录（2026-11-26）

- frontend：node node_modules/vitest/vitest.mjs run，49 个测试文件、296 项通过；暂存构建包含 vue-tsc -b 类型检查。
- backend：./mvnw.cmd -o test -Dbetween.capsules.scheduling-enabled=false，759 项、0 失败、371 项按环境条件跳过（388 项实际执行）。胶囊 H2 + MySQL 子类单独运行 24 项，均通过。
- 独立浏览器使用本地 H2 验证服务和独立端口，不复用开发站点：node node_modules/@playwright/test/cli.js test -c playwright.time-capsules.config.ts，5 项 Chromium 流程通过；包含移动端无横向溢出检查、中断重试去重与到期界面验证。
- 测试日志、浏览器截图和本地复验构建记录保存在 runtime/time-capsule-validation-20261126/（已忽略，不进入 Git）。
- node scripts/build-frontend.mjs --stage-only 构建和入口资源核验通过，不替换网站入口。检查副本位于 runtime/frontend-builds/2026-11-26T04-14-31.793Z-26fb528d-bad2-474d-91cf-b5aa96554ca0/dist（本机生成产物，runtime/ 被忽略，不入库）。
- 真实 MySQL 复验发现 DATETIME 经 JDBC Timestamp 在非 UTC 运行环境出现二次时区偏移，现以 LocalDate / LocalDateTime 直接映射并补入文档。scripts/test-mysql.ps1 已加入 MySqlTimeCapsuleTest，便于之后的项目测试库回归。
- 只操作本地独立测试库、独立浏览器 H2 数据库与构建暂存目录；未迁移或覆盖生产库、未部署远程服务，也未替换正在使用的前端入口。
