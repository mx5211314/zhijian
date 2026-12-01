# 技术架构

## 技术栈
- 前端：Vue 3、TypeScript、Vite、Tailwind CSS、Vue Router、Pinia、Axios、Lucide。
- 后端：Java 21、Spring Boot 3.5、Spring Security、MyBatis-Plus、Bean Validation。
- 数据：MySQL 8.4、Flyway；本机主库 zhijian_db，独立测试库 zhijian_test_db；H2 作为可回退的 demo 环境保留。
- 部署：Docker Compose、Nginx；前后端同源，开发时由 Vite 代理 `/api`。
- 测试：Vitest、Playwright、JUnit、Spring Boot / MockMvc。

## 单体、模块化，而不是微服务
后端按 auth、circle、activity、content、media、notification、profile、safety、publication 划分业务。领域数据库共用一个实例，API 边界独立。
第一版不引入 Redis、消息队列、Elasticsearch；出现实际容量或多实例需求后再添加。

## 安全
- Spring Security Session 登录，HttpOnly / SameSite Cookie；生产启用 Secure。
- 开启 CSRF；前端登录前读取 token，登录 / 退出后重新读取。
- 密码 BCrypt 散列；不把 Session 凭据写入 localStorage。
- 邮箱绑定 / 找回复用账号锁、BCrypt、auth_version 与 CSRF；挑战只存散列，默认禁用真实 SMTP，队列投递不把邮箱或验证码写入日志。
- 本机允许直接注册个人账号，注册不自动授予圈子权限；邀请作为可选入圈凭证。prod 默认邀请制，由 `between.registration.mode` 在服务端执行策略。
- 业务服务统一检查圈子成员、作者身份及附件所属内容。
- H2 控制台关闭；生产配置不加载示例账号和示例内容。
- 所有写接口使用校验与事务；动态 SQL 不拼接用户提供的列名或排序表达式。

## 数据表
`app_user`、`account_recovery_code`、`account_email_challenge`、`circle`、`circle_member`、`circle_invite`、`circle_activity`、`activity_rsvp`、`post`、`post_draft`、`draft_media`、`media_asset`、`contribution`、`comment_entry`、`post_reaction`、`bookmark`、`notification_entry`。
关系表有唯一约束，主要浏览查询有索引。跨圈的主记录不合并公开；图片通过受保护接口访问。
活动是独立私密模块，UTC 时间存储（MySQL 使用 DATETIME(6)，不受 TIMESTAMP 2038 边界影响）、北京时间输入 / 展示；报名绑定当前 circle_member，退圈级联清除。写事务按圈子 → 活动锁顺序重新鉴权，幂等键防重复创建，revision 防止编辑覆盖；所有统计与名单使用同一成员 / 屏蔽过滤。现有 notification_entry.activity_id 仍表示评论和补充互动，不改其语义。

## 入圈审批

circle_join_request 为独立申请表，V19 在 H2 / MySQL 各自追加，不修改旧迁移或既有成员。单条邀请按唯一 invite_id 绑定一位申请人；审批通过才插入 circle_member，角色固定 MEMBER。注册与申请保持同一事务，旧 accept 接口也不直接入圈。

写入按圈子 → 邀请 → 申请加锁，审批再按用户主键顺序锁定参与账号，与屏蔽锁顺序一致。并发审批、拒绝与通过、撤回与通过只能产生一个最终状态；同动作重试不重复建成员，历史批准不恢复退圈资格。读取管理列表和提醒都重新检查当前管理角色与屏蔽，申请人只能读取本人申请；DTO 不包含邮箱、头像照片、个人封面或圈内内容。

GET /api/join-requests、/{id}、/summary、POST /{id}/withdraw、PUT /{id}/read 服务本人；GET /api/circles/{circleId}/join-requests?status=PENDING|HISTORY 与 POST /{id}/decision 服务圈主和管理员。列表按 id 游标每页 20 条，计数与列表在同一只读事务快照中；时间为 UTC 存储、带时区返回，北京时间显示。详见 docs/CIRCLE-JOIN-APPROVAL.md。

## 媒体
照片导入沿用受控的照片上传和现有记录 / 草稿接口，不新增服务端存储和权限旁路。EXIF 拍摄日期只在浏览器本地解析、重新编码前提供为用户确认提示，原始元数据仍不会上传。重复图片提醒只比较当前编辑器会话选中照片的原始文件 SHA-256；不声称识别相似图片或扫描服务端历史附件。
照片导入沿用受控的照片上传和现有记录 / 草稿接口，不新增服务端存储和权限旁路。EXIF 拍摄日期只在浏览器本地解析、重新编码前提供为用户确认提示，原始元数据仍不会上传。重复图片提醒只比较本次打开编辑器期间选中的原始文件 SHA-256；不声称识别相似图片或扫描服务端历史附件。

主动公开分享使用独立 publication 模块与 post_publication 授权，保留原隐私范围。GET /api/public/posts/{token} 和对应媒体 GET 可匿名读取，所有读取使用公开 DTO、同一事务快照并逐次验证授权、revision、原作者资格、隐藏和屏蔽。分享管理入口为 /api/posts/{id}/publication 和 /publish-public；确认带 revision 和 confirmed，撤回返回 204。公开举报走 /api/public/posts/{token}/reports，审核只返回公开投影。细则见 docs/PUBLIC-SHARING-DESIGN.md。
开发版使用后端本地私有文件目录和数据库元数据。上传仅接收 JPEG / PNG，限制大小与解码像素，重新编码去除元数据；读取附件仍需通过内容权限。
`MediaStorage` 是可替换接口，朋友内测版使用持久化私有卷并通过鉴权 API 读取；规模变化时可替换 COS / OSS / S3。不能把上传目录直接映射成公开静态站点。备份同时保留业务库和私有图片，恢复必须进入空新实例。
示例图片不是用户隐私数据，只在 demo 环境装载。
个人空间封面使用独占媒体引用，与照片头像相同的本人 / 当前共同圈友权限；替换或恢复默认在事务内解除旧引用，提交后清理文件，公开投影不含封面或邮箱。规则见 docs/EMAIL-RECOVERY-AND-SPACE.md。

## API 约定
- `/api/auth/csrf`、`/api/auth/config`、`/api/auth/login`、`/api/auth/logout`、`/api/auth/register`、`/api/auth/me`。
- `/api/circles`、`/api/circles/{id}`、`/api/circles/{id}/members`、`/api/circles/{id}/invites`、`/api/invitations/{token}`。
- `GET /api/circles/{id}/photos?cursor=` 按照片独立分页，同时包含主图与补充照片；成员和圈子条件进入 SQL 后再分页。图片直链仍由 `/api/media/{id}` 鉴权。
- `/api/posts`、`/api/posts/{id}`、`/api/posts/{id}/comments`、`/api/posts/{id}/contributions`、`/api/posts/{id}/reaction`、`/api/posts/{id}/bookmark`。
- `/api/posts/{id}` 的 PATCH 仅允许作者修改可编辑内容；revision 用于检测并发覆盖。
- `/api/drafts`、`/api/drafts/{id}`、`/api/drafts/{id}/publish` 提供仅本人可见的服务端草稿流程。
- 个人草稿停止输入 1.2 秒后保存，分别显示云端与本机保存时间；慢请求期间可继续输入，跨标签页冲突保留本机内容并等待用户选择。沿用 revision 和既有权限，通知不携带正文，详细契约与验收见 `docs/DRAFT-AUTOSAVE.md`。
- `/api/media`、`/api/media/{id}`、`/api/notifications`、`/api/profile`、`/api/auth/security`。
- 照片导入预览不新增 API：确认后沿用 `/api/drafts` 或既有记录发布接口；每条记录最多 6 张图片的限制不变。
- 照片导入预览不新增 API：确认后沿用 `/api/drafts` 或既有记录发布接口；每条记录的最多 6 张图片限制不变。
- `/api/auth/email`、`/api/auth/email/code`、`/api/auth/email/verify` 为本人邮箱管理；`/api/auth/email-recovery/config`、`/code`、`/reset` 为独立匿名找回入口，写操作仍需 CSRF，未知账号申请不暴露存在性。
- `PATCH /api/profile` 可选 `cover: { mediaId: string|null, position: 0..100 }`，省略保持原封面，null 恢复默认；不把邮箱加入 UserView。
- `GET /api/memories` 使用同一读权限查询和只读事务，按发生日期分页，支持 timeline / on-this-day / undated、圈子 / 年份 / 搜索；年份与未注明日期统计不越权。接口见 docs/MEMORY-TIMELINE.md。
- `/api/circles/{circleId}/activities` 提供圈内活动分页和幂等创建；`/{id}` 详情 / 编辑、`/response` 三态报名 / 撤回、`/responses` 当前可见参与者分页、`/cancel` 和 `/complete` 版本检查操作、`/memory-template` 已结束活动的私密回忆预填。全部要求登录和当前圈友资格，归档只读，不新增公开分享或真实邮件。接口见 docs/CIRCLE-ACTIVITIES.md。
- `/api/announcements`、`/{id}`、`/summary` 与本人已读接口只读取已发布的站点纯文本公告；修订后重新未读。`/api/admin/**` 使用显式管理员白名单管理公告和本机邮件配置，管理员不获得圈子私密内容权限。`/api/profile/summary` 与单条朋友互动已读沿用当前成员和屏蔽规则。详细契约见 docs/ADMIN-ANNOUNCEMENTS-AND-NOTIFICATIONS.md。
- 错误统一返回 `{ code, message }`，不把 SQL、路径或堆栈返回给浏览器。

## 维护约定
- 依赖锁定，前端严格类型检查；服务端鉴权必须有集成测试。
- 数据库修改必须新建 Flyway 迁移，不改已执行迁移。
- 提交前运行前端类型检查、构建、单元测试与后端测试。
- 不把 demo 模式的便利设置带到生产。
- MySQL 本地接入使用独立的应用 / 迁移 / 测试账号，应用仅有主库 DML 权限。
- MySQL 执行 Flyway 前核对实际数据库名和账号，禁止连到其他项目业务库。
- H2 历史基线位于 db/migration，MySQL 基线与后续迁移位于 db/mysql，不能交叉执行。
