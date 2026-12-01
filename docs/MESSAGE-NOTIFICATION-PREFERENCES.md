# 消息与免打扰

2026-11-26。本轮只处理消息提醒；与同工作区的其他任务保留各自改动。

## 产品行为

- 消息留存、未读状态与提醒资格分开。关闭分类、站内提醒、圈子免打扰或进入安静时段，都不删除消息、不代替用户标记已读；仍可主动打开通知中心查看。
- 评论、回复、@提及、共同补充、活动、纪念日分别开关，默认开启。回复与提及沿用圈子互动模块的契约，同一动作按其规则去重。
- 站内提醒控制导航和铃铛角标。系统公告单独选择站内与邮件，公告列表继续可查看。
- 邮件默认关闭，用户必须主动勾选并保存，且账号已有验证邮箱、邮件服务可用。订阅同时绑定当前验证邮箱和验证时间，换绑后需重新订阅，换回原邮箱也不能自动恢复；退订后不再发送。互动摘要与公告分别记录订阅起点，只处理本渠道订阅之后的新消息。已订阅时邮件服务暂不可用不妨碍修改其他偏好或退订。邮件只含消息数量及登录查看提示，不包含私密正文、圈名、照片、邮箱验证码。
- 圈子免打扰提供 1 小时、8 小时、1 天、7 天和手动恢复；只影响本人，可随时提前恢复。退圈后原免打扰设置随成员关系删除，重新入圈重新设置。
- 安静时段按用户 IANA 时区解释，默认 Asia/Shanghai；可跨午夜，起止时间相同视为无效。免打扰和安静时段内的邮件延后，在仍有权限、仍未读、仍订阅时发送。
- 重复提醒间隔支持 0、15、30、60、180 分钟。站内将同一来源、同一分类、同一触发人的短期未读消息合并计数；邮件按用户汇总发送并遵守同一最小间隔。
- 活动及纪念日消息复用聚会与纪念日模块的个人订阅、去重和权限规则（见 GATHERINGS-AND-ANNIVERSARIES.md）。不额外创建另一套提醒。生成消息时不套用本页的全局渠道、分类、免打扰及安静时段，保证主动查看与仅邮件订阅仍然有效；角标和邮件投递时再检查。纪念日日期规则沿用该模块，安静时段按本页用户时区解释。
- 定时任务每分钟按用户主键分批处理。邮件投递前重新检查分类、订阅、安静时段、免打扰、当前成员身份、屏蔽、内容隐藏、已读状态与已投递记录。SMTP 失败保留待发送状态，最短一分钟后重试；SMTP 超时存在邮件系统本身的不确定性，不宣称端到端恰好一次。

## 接口

所有接口要求本人登录，写操作要求 CSRF。时间戳返回 UTC，安静时段返回 HH:mm。
免打扰截止时间 mutedUntil 携带 Z 时区标识，前端按设置中选定的时区显示，避免浏览器本机时区造成偏差。

- GET /api/notifications/preferences：返回 {settings:{分类开关、站内/邮件开关、独立公告渠道、时区、安静时段、重复间隔、revision},emailAvailable,emailVerified,circles}。circles 为本人当前成员圈子及免打扰状态。无设置行时返回默认值，不隐式订阅邮件。
- PUT /api/notifications/preferences：完整保存偏好，必须带当前 revision；并发过期返回 409。字段为 commentEnabled、replyEnabled、mentionEnabled、contributionEnabled、activityEnabled、anniversaryEnabled、inAppEnabled、emailEnabled、announcementInApp、announcementEmail、quietEnabled、quietStart、quietEnd、timeZone、repeatMinutes。
- PUT /api/notifications/circles/{circleId}/mute，body { durationMinutes: 60|480|1440|10080|0 }；0 表示手动恢复前持续。DELETE 同路径提前恢复。查询及修改均要求当前成员身份。
- GET /api/notifications：保留原消息列表契约。关闭提醒后原列表仍可查看、逐条或批量标记已读。回复、提及的新增字段见 CIRCLE-INTERACTIONS.md。
- GET /api/occasion-notices：沿用现有活动与纪念日列表及已读接口。
- GET /api/notifications/attention：返回 {responseIds,occasionIds,announcementCount}，均为当前有权限、未读且符合提醒偏好的消息；同来源重复提醒已合并。导航和铃铛使用此接口；通知中心使用原始未读数量，主动进入后能看到全部消息。入圈申请沿用独立提醒。

## 数据与验证

使用新的 Flyway V31 与 V34 同时覆盖 H2 与 MySQL，不改已有迁移。偏好表、成员免打扰表、邮件投递记录与原通知留存分离；V34 增加验证身份及独立公告订阅起点。原活动、纪念日来源继续由其所属模块维护。

验证覆盖分类与渠道默认值、主动订阅条件、跨午夜与时区、并发版本、圈外与退圈权限、屏蔽/隐藏/删除后的通知不可见、回复与提及去重、活动/纪念日重复生成、邮件退订/已读/免打扰/安静时段/重试及浏览器保存与恢复。使用隔离测试库和本地测试邮箱，不操作真实订阅或发送真实用户邮件。

## 2026-11-26 本地验收

- 后端独立源码快照全量回归：314 条执行通过，286 条 MySQL 条件测试按配置跳过。修正免打扰截止时间的 UTC 标识后，15 条提醒集成测试再次通过，独立 JAR 打包成功。
- MySQL 实库：独立的 zhijian_test_db 中，15 条 MySqlNotificationPreferencesTest 与 3 条 MySqlDatabaseGuardTest 通过；Flyway 验证 29 个迁移，数据库版本为 V34。本次未执行完整 MySQL 测试清单。
- 前端全量单元测试：42 个文件、248 条测试通过；类型检查与生产模式构建通过，产物暂存在 runtime/frontend-builds，不替换运行中的网站。
- Chromium 浏览器：4 条流程全部通过，覆盖关闭提醒后仍保留未读并能主动查看、恢复角标、保存失败重试、409 冲突重新加载、免打扰不覆盖未保存分类、邮箱验证及主动订阅/退订、本地 SMTP 接收计数摘要。退订后发布公告不发送，重新订阅只发送新公告。
- 浏览器时区设为 America/Los_Angeles，核对 Asia/Shanghai 免打扰截止显示；1440、390、320 像素宽度无横向溢出。提醒设置通过 WCAG 2 A/AA 自动检查，桌面和手机截图已人工查看。

原始结果、构建日志和两张截图保存在 runtime/notification-validation-20261126。这里只完成开发与本地验收，未更新线上服务，也未验证真实邮件服务商的投递。

## 复现命令

在 backend 目录运行 ./mvnw.cmd package，使用 Java 21；如果另有任务正在构建，同步源码到独立目录后打包，避免共用 target。

在 frontend 目录执行：

```powershell
npm.cmd test
node ../scripts/build-frontend.mjs --stage-only
npm.cmd run test:e2e:notifications
```

提醒浏览器验收独占 5181、18131、18134 三个本地端口，使用 H2 内存库、本地测试 SMTP 和独立 JAR 副本。默认读取 backend/target/zhijian-api.jar，结果写入 runtime/notification-e2e；需要指定独立构建时，可在 frontend 目录执行：

```powershell
$env:BETWEEN_NOTIFICATION_E2E_JAR = (Resolve-Path '../runtime/notification-validation-20261126/backend/target/zhijian-api.jar').Path
$env:BETWEEN_NOTIFICATION_E2E_DIRECTORY = [IO.Path]::GetFullPath('../runtime/notification-validation-20261126')
try { npm.cmd run test:e2e:notifications }
finally {
  Remove-Item Env:BETWEEN_NOTIFICATION_E2E_JAR -ErrorAction SilentlyContinue
  Remove-Item Env:BETWEEN_NOTIFICATION_E2E_DIRECTORY -ErrorAction SilentlyContinue
}
```

提醒用例通过单独的 Playwright 配置运行，常规 test:e2e 不重复加载它。scripts/test-mysql.ps1 已纳入 MySqlNotificationPreferencesTest；运行该脚本会执行整份 MySQL 清单，需要先准备独立测试库。
