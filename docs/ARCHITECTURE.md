# 技术架构

## 技术栈
- 前端：Vue 3、TypeScript、Vite、Tailwind CSS、Vue Router、Pinia、Axios、Lucide。
- 后端：Java 21、Spring Boot 3.5、Spring Security、MyBatis-Plus、Bean Validation。
- 数据：MySQL 8.4、Flyway；本机主库 zhijian_db，独立测试库 zhijian_test_db；H2 作为可回退的 demo 环境保留。
- 部署：Docker Compose、Nginx；前后端同源，开发时由 Vite 代理 `/api`。
- 测试：Vitest、Playwright、JUnit、Spring Boot / MockMvc。

## 单体、模块化，而不是微服务
后端按 auth、circle、content、media、notification、profile、safety、publication 划分业务。领域数据库共用一个实例，API 边界独立。
第一版不引入 Redis、消息队列、Elasticsearch；出现实际容量或多实例需求后再添加。

## 安全
- Spring Security Session 登录，HttpOnly / SameSite Cookie；生产启用 Secure。
- 开启 CSRF；前端登录前读取 token，登录 / 退出后重新读取。
- 密码 BCrypt 散列；不把 Session 凭据写入 localStorage。
- 本机允许直接注册个人账号，注册不自动授予圈子权限；邀请作为可选入圈凭证。prod 默认邀请制，由 `between.registration.mode` 在服务端执行策略。
- 业务服务统一检查圈子成员、作者身份及附件所属内容。
- H2 控制台关闭；生产配置不加载示例账号和示例内容。
- 所有写接口使用校验与事务；动态 SQL 不拼接用户提供的列名或排序表达式。

## 数据表
`app_user`、`account_recovery_code`、`circle`、`circle_member`、`circle_invite`、`post`、`post_draft`、`draft_media`、`media_asset`、`contribution`、`comment_entry`、`post_reaction`、`bookmark`、`notification_entry`。
关系表有唯一约束，主要浏览查询有索引。跨圈的主记录不合并公开；图片通过受保护接口访问。

## 媒体

主动公开分享使用独立 publication 模块与 post_publication 授权，保留原隐私范围。GET /api/public/posts/{token} 和对应媒体 GET 可匿名读取，所有读取使用公开 DTO、同一事务快照并逐次验证授权、revision、原作者资格、隐藏和屏蔽。分享管理入口为 /api/posts/{id}/publication 和 /publish-public；确认带 revision 和 confirmed，撤回返回 204。公开举报走 /api/public/posts/{token}/reports，审核只返回公开投影。细则见 docs/PUBLIC-SHARING-DESIGN.md。
开发版使用后端本地私有文件目录和数据库元数据。上传仅接收 JPEG / PNG，限制大小与解码像素，重新编码去除元数据；读取附件仍需通过内容权限。
`MediaStorage` 是可替换接口，朋友内测版使用持久化私有卷并通过鉴权 API 读取；规模变化时可替换 COS / OSS / S3。不能把上传目录直接映射成公开静态站点。备份同时保留业务库和私有图片，恢复必须进入空新实例。
示例图片不是用户隐私数据，只在 demo 环境装载。

## API 约定
- `/api/auth/csrf`、`/api/auth/config`、`/api/auth/login`、`/api/auth/logout`、`/api/auth/register`、`/api/auth/me`。
- `/api/circles`、`/api/circles/{id}`、`/api/circles/{id}/members`、`/api/circles/{id}/invites`、`/api/invitations/{token}`。
- `GET /api/circles/{id}/photos?cursor=` 按照片独立分页，同时包含主图与补充照片；成员和圈子条件进入 SQL 后再分页。图片直链仍由 `/api/media/{id}` 鉴权。
- `/api/posts`、`/api/posts/{id}`、`/api/posts/{id}/comments`、`/api/posts/{id}/contributions`、`/api/posts/{id}/reaction`、`/api/posts/{id}/bookmark`。
- `/api/posts/{id}` 的 PATCH 仅允许作者修改可编辑内容；revision 用于检测并发覆盖。
- `/api/drafts`、`/api/drafts/{id}`、`/api/drafts/{id}/publish` 提供仅本人可见的服务端草稿流程。
- `/api/media`、`/api/media/{id}`、`/api/notifications`、`/api/profile`、`/api/auth/security`。
- 错误统一返回 `{ code, message }`，不把 SQL、路径或堆栈返回给浏览器。

## 维护约定
- 依赖锁定，前端严格类型检查；服务端鉴权必须有集成测试。
- 数据库修改必须新建 Flyway 迁移，不改已执行迁移。
- 提交前运行前端类型检查、构建、单元测试与后端测试。
- 不把 demo 模式的便利设置带到生产。
- MySQL 本地接入使用独立的应用 / 迁移 / 测试账号，应用仅有主库 DML 权限。
- MySQL 执行 Flyway 前核对实际数据库名和账号，禁止连到其他项目业务库。
- H2 历史基线位于 db/migration，MySQL 基线与后续迁移位于 db/mysql，不能交叉执行。
