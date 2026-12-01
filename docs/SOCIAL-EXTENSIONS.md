# 私信、主动发现与公开活动 · 2026-11-26

## 产品和权限

- 私信独立于圈子内容。当前共同圈友可以直接发起聊天；其他人只可从主动公开的作者入口发送一条消息申请，接收人同意后才能继续。拒绝 / 拒收后不能重新发送申请；历史聊天只有双方可读。退圈不删除双方已有私信，也不授予任何圈内内容权限。
- 本人可选择接收消息申请、仅圈友、全部拒收。每次发送重新检查接收设置与双向屏蔽；屏蔽停止双方继续发送。可以从会话屏蔽陌生人，仍可查看自己的聊天证据并举报。
- 陌生申请每日最多 5 个，消息每分钟最多 30 条，举报每日最多 20 次。创建 / 发送带 requestKey，同键同内容重试不重复写入，复用不同内容返回 409。消息纯文本最多 2000 字，不支持附件。
- 私信举报仅向显式配置的审核员开放被举报的单条消息快照，不开放整个聊天、圈子、邮箱或私有头像。审核员可以移除该条消息或驳回；被举报人不能读取举报人身份和说明，举报人可查看自己的提交与处理结果。
- 现有分享链接维持原有范围。只有作者在分享预览中另行确认“加入公开发现”，对应版本才进入搜索、作者页、关注流和推荐；默认不选中。公开身份只使用随机作者编号、昵称与颜色，不复用私人资料。
- 发现只查询有效的独立日常授权；版本变化、撤回分享、退圈、归档、他人参与或审核隐藏立即从查询及详情失效。搜索、分页、推荐均先进行资格和双向屏蔽过滤；关注不授予私有内容或图片权限。
- 兴趣由用户自行填写，最多 5 项。推荐仅使用主动公开标签、本人兴趣与关注关系；不读取私密圈子的正文、活动或成员关系来推测兴趣。未选兴趣时展示最近公开内容并明确标识。
- 公开活动在发现页由作者独立填写并明确确认，不转换、引用或复制圈内活动。仅公开标题、说明、时间、自愿填写的地点和标签；支持本人修改与撤回。发现推荐只显示尚未结束的活动，撤回停止详情读取；不自动报名、邀请或发送真实消息。
- 新模块复用 Session / CSRF，写入按参与账号主键顺序加锁，消息随后锁会话；分页有界，读取返回 no-store。不修改生产配置，不启动远程部署。

## 接口

| 方法和路径 | 内容 |
| --- | --- |
| GET /api/messages/settings；PUT 同路径 | 本人消息接收模式 REQUESTS / CIRCLE / NOBODY |
| GET /api/messages/contacts | 当前共同圈友最小资料 |
| GET /api/messages/conversations?cursor= | 本人会话 / 申请，每页 20 条 |
| POST /api/messages/conversations | {targetUserId 或 authorKey,body,requestKey}，圈友直聊或一条申请 |
| GET /api/messages/conversations/{id}?before= | 本人会话及消息，每页 40 条 |
| POST /api/messages/conversations/{id}/messages | {body,requestKey} |
| POST /api/messages/conversations/{id}/decision | {action:ACCEPT/DECLINE/REFUSE}，申请只允许接收人决策 |
| PUT /api/messages/conversations/{id}/read | {messageId}，只标记实际已呈现范围 |
| POST /api/messages/conversations/{id}/block | 屏蔽该会话另一方，幂等 |
| POST /api/messages/reports | {messageId,reason,details}，本人收到的单条消息 |
| GET /api/messages/reports | 本人举报进度 |
| GET /api/moderation/message-reports；POST /{id}/decision | 配置审核员只读举报快照；{action:REMOVE/DISMISS,note} |
| GET /api/discovery/preferences；PUT 同路径 | {interests:string[]} |
| GET /api/posts/{id}/discovery；PUT；DELETE | 作者查看 / {revision,confirmed:true,tags} 加入 / 撤回发现 |
| GET /api/discovery/posts?mode=latest/following/recommended&search=&tag=&author=&cursor= | 有效公开投影，每页 12 条，id 游标 |
| GET /api/discovery/authors/{key}；PUT /{key}/follow | 最小公开作者；{active}，关注不开放私密资料 |
| POST /api/discovery/authors/{key}/block | 从有效公开作者入口屏蔽，双方登录后隐藏公开内容并停止私信 |
| GET /api/discovery/following | 本人关注列表 |
| GET /api/discovery/activities?mode=&search=&author=&mine= | 公开活动每页 12 条；mine 仅本人管理 |
| POST /api/discovery/activities | {title,description,startsAt,endsAt,location,tags,confirmed:true,requestKey} |
| GET /api/discovery/activities/{key}；PATCH；DELETE | 活动详情；本人带 revision 和 confirmed 修改；带 revision 撤回 |

## 数据和并行工作

使用 H2 / MySQL V21。当前并行改动中，V20 是离线写作，聚会与纪念日已调整为 V30；本模块保持 V21。新表 social_identity、social_preference、direct_conversation、direct_message、direct_message_report、discovery_entry、author_follow、public_social_activity。discovery_entry 外键依赖 post_publication，旧授权删除即级联撤回；独立身份不含私人媒体。主要新增模块、独立前端 API / 类型 / 样式与测试，对路由、导航、分享预览作必要接入。验证使用 runtime/social-validation-20261126 独立后端快照及 5186 / 18086 端口，避免共享 target 被其他构建覆盖。

## 验证

2026-11-26 本地验证结果如下，均使用独立测试数据，未部署远程服务。工作区有其他任务持续写入，下列结果仅对应各轮明确保存的源码、日志及构建产物，不代表之后所有并行改动均已完成验收。

| 检查 | 结果与证据 |
| --- | --- |
| 前端全量单元测试 | 11:17 运行，44 个文件、261 项通过，npm test -- --reporter=dot；日志 runtime/social-validation-20261126/frontend-unit-integration.log |
| 前端类型与生产构建 | 11:22 运行 node scripts/build-frontend.mjs --stage-only 通过；包含 vue-tsc 与 Vite，日志 runtime/social-validation-20261126/frontend-build-delivery.log |
| 后端全量 verify | integration/backend 隔离快照实际执行 324 项、失败 0、错误 0，另跳过 295 项条件测试；11:14 完成，日志 runtime/social-validation-20261126/integration-verify-fixed.log |
| 社交权限 H2 | SocialExtensionsIntegrationTest 12 项通过 |
| 社交权限真实 MySQL | MySqlSocialExtensionsTest 12 项通过，连接 zhijian_test_db；日志 runtime/social-validation-20261126/mysql-social.log |
| 浏览器完整流程 | 11:17 运行，4 项通过，日志 runtime/social-validation-20261126/browser-integration-final.log；使用 integration/backend 的 verify 产物和当时的前端开发源码，不是生产静态产物的浏览器验收 |
| 桌面与手机显示 | 检查桌面发现页与 390 × 844 手机页面；浏览器断言入口可达且无横向溢出，截图保存在同目录 browser-results |

后端权限集成覆盖圈友 / 陌生申请 / 接收设置 / 拒绝 / 屏蔽 / 第三者越权 / CSRF / 幂等、举报审核隔离、显式发现授权、私有内容不入搜索、关注与兴趣、授权失效和活动撤回。社交模块 8 个 Java 源文件在 MySQL 测试与最终全量 verify 之间的 SHA-256 一致。

浏览器覆盖：分享发现授权默认关闭、独立加入与撤回；搜索、关注、兴趣推荐、公开活动创建与撤回；陌生人发送一条申请、对方接收后双向聊天、举报与屏蔽；手机入口和布局。补充模拟作者资料延迟响应，确认作者尚未加载时发送按钮禁用，加载完成后正常提交，修复原先偶发的“请选择一位圈友”提示。

集成回归曾出现两条通知订阅测试偶发失败。隔离诊断记录显示，入库后的订阅时间比测试消息时间晚 1 微秒，消息按现有规则被当作订阅前内容过滤。NotificationPreferencesIntegrationTest 改为从持久化的订阅时间构造明确晚于订阅的事件，并为安静时段选择后续日期；业务过滤规则未修改。修复后的完整 verify 中，该类 15 项全部通过。后续并行任务还为重新订阅前的旧事件补充了明确时间间隔，该后续改动不包含在本轮 11:14 的隔离快照内。

11:17 的前端构建尝试遇到并行开发暂未落盘的 LedgerDetailPanel.vue，以及 FootprintReferencePicker.vue 将 PointerEvent 传给布尔参数的类型问题。账本组件随后由并行任务补齐；本轮将地点关联选择器的重试事件改为 load()，不再传入点击事件。11:22 的类型检查和生产构建已通过。

## 文件与复验

- 后端模块：backend/src/main/java/cn/between/social/；H2 / MySQL 迁移分别在 backend/src/main/resources/db/migration/V21__social_extensions.sql、backend/src/main/resources/db/mysql/V21__social_extensions.sql。
- 前端页面：frontend/src/views/MessagesView.vue、frontend/src/views/DiscoverView.vue；授权、公开活动编辑与举报审核组件在 frontend/src/components/DiscoveryConsent.vue、PublicActivityEditor.vue、MessageSafetyPanel.vue。
- 接口与样式：frontend/src/lib/social-api.ts、frontend/src/styles/social.css、frontend/src/styles/social-shell.css；App.vue、router.ts、PublicationModal.vue、PolicyView.vue 接入入口与说明。
- 验收：backend/src/test/java/cn/between/SocialExtensionsIntegrationTest.java、MySqlSocialExtensionsTest.java；frontend/tests/social-extensions.spec.ts、frontend/playwright.social.config.ts。scripts/test-mysql.ps1 已加入 MySqlSocialExtensionsTest。
- 本轮前端产物：runtime/frontend-builds/2026-11-26T03-22-45.718Z-3dcff4fd-646d-474c-a3b7-67e3427058a5/dist。构建仅暂存，没有替换正在服务的网站文件。
- 本轮后端产物：runtime/social-validation-20261126/integration/backend/target/zhijian-api.jar；SHA-256：3D1AFE86726B57E077F901FCBBAE933F36A961A9753D7CB93CCD97F72EFADD0E。

浏览器复验在 frontend 目录运行 npm exec -- playwright test --config playwright.social.config.ts。scripts/run-social-e2e.mjs 默认使用 backend/target/zhijian-api.jar，也支持 BETWEEN_SOCIAL_BACKEND_JAR 指定独立构建；每轮复制 JAR 到 runtime/social-e2e 随机目录，使用内存库和独立端口，隔离数据库、SMTP 和管理员环境变量。
