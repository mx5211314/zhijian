# 数据字典

仅描述之间项目的业务表；数据库固定为 zhijian_db，测试库为 zhijian_test_db。

## account_email_challenge

一次性邮箱验证与找回挑战，只保存验证码散列

| 字段 | 说明 |
| --- | --- |
| id | 随机挑战标识 |
| user_id | 挑战所属账号 |
| purpose | BIND绑定或RESET找回，不可混用 |
| email_address | 本次目标邮箱 |
| code_hash | BCrypt验证码散列，不保存明文 |
| auth_version | 申请时的认证版本 |
| failures | 错误次数，最多五次 |
| created_at | 申请时间，UTC |
| expires_at | 验证码截止时间，UTC |
| used_at | 消费或作废时间，UTC |

## account_login_device

账号登录设备，仅保存会话与浏览器令牌散列和脱敏网络信息

| 字段 | 说明 |
| --- | --- |
| id | 展示给本人用于管理的随机设备标识，不是会话凭证 |
| user_id | 所属账号 |
| session_hash | Session ID 的 SHA-256，不保存登录凭证 |
| browser_hash | 浏览器识别令牌的 SHA-256 |
| auth_version | 登记时的账号认证版本 |
| device_name | 从系统和浏览器识别的辅助名称 |
| address_hint | 脱敏网络地址，不信任客户端转发头 |
| signed_in_at | 本次登录时间，UTC |
| last_active_at | 最近活动时间，UTC，最多每三十秒更新一次 |
| expires_at | 会话到期时间，UTC |
| revoked_at | 退出或撤销时间，UTC |

## account_recovery_code

账号一次性恢复码，仅展示一次，散列保存

| 字段 | 说明 |
| --- | --- |
| id | 恢复码记录主键 |
| user_id | 恢复码所属用户 |
| code_hash | 高熵恢复码的 SHA-256 散列，不保存明文 |
| created_at | 恢复码生成时间，UTC |
| used_at | 恢复码使用时间，为空表示尚未使用 |

## account_security_event

本人账号安全操作记录及站内安全提醒

| 字段 | 说明 |
| --- | --- |
| id | 安全记录游标 |
| user_id | 所属账号 |
| kind | 成功操作类型 |
| body | 不含密码、验证码、恢复码或完整邮箱的说明 |
| device_name | 操作设备名称 |
| address_hint | 脱敏网络地址 |
| alert | 是否作为安全提醒 |
| created_at | 操作时间，UTC |
| read_at | 已读时间，UTC |

## activity_rsvp

绑定当前成员关系的活动报名，退圈时移除且不会随重入恢复

| 字段 | 说明 |
| --- | --- |
| id | 活动报名主键 |
| activity_id | 关联圈内活动主键 |
| member_id | 关联当前圈子成员关系主键 |
| response | 活动报名响应：GOING 参加、TENTATIVE 待定、DECLINED 不参加 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## admin_audit

管理操作轨迹，不记录密码、SMTP授权码或公告正文

| 字段 | 说明 |
| --- | --- |
| id | 管理审计主键 |
| actor_id | 执行操作的用户主键 |
| announcement_id | 关联站点公告主键 |
| action | 管理员执行的公告或运维操作类型 |
| created_at | 创建时间，UTC |
| operations_target | 关联运维操作目标标识 |

## announcement_read

按本人和公告内容版本保存已读，更新后重新提醒

| 字段 | 说明 |
| --- | --- |
| id | 公告已读关系主键 |
| announcement_id | 关联站点公告主键 |
| user_id | 关联用户主键 |
| read_revision | 已读公告的内容修订号 |
| read_at | 本人阅读时间，UTC |

## app_user

用户账号与个人资料

| 字段 | 说明 |
| --- | --- |
| id | 用户主键 |
| username | 唯一登录账号，统一保存为小写 |
| password_hash | BCrypt 密码散列，不保存明文密码 |
| display_name | 朋友看到的昵称 |
| bio | 个人简介 |
| avatar_color | 文字头像的预设颜色 |
| created_at | 账号创建时间，UTC |
| auth_version | 账号认证版本，递增后旧 Session 立即失效 |
| password_changed_at | 最近修改密码的时间，UTC |
| avatar_media_id | 当前私有照片头像，不对公开分享暴露 |
| email_address | 仅账号安全使用的已验证邮箱，不进入共享用户投影 |
| email_verified_at | 邮箱验证成功时间，UTC |
| profile_cover_media_id | 本人和符合共同圈子条件的朋友可读的空间封面 |
| profile_cover_position | 个人封面纵向焦点，0到100 |

## author_follow

用户对公开作者的关注关系

| 字段 | 说明 |
| --- | --- |
| id | 作者关注关系主键 |
| user_id | 发起关注的用户主键 |
| author_id | 被关注作者用户主键 |
| created_at | 创建时间，UTC |

## bookmark

用户收藏的记录，收藏不授予额外查看权限

| 字段 | 说明 |
| --- | --- |
| id | 收藏关系主键 |
| user_id | 收藏者用户主键 |
| post_id | 被收藏的记录主键，与用户组成唯一关系 |
| created_at | 收藏时间，UTC |
| folder_id | 所属个人收藏夹，空为默认收藏 |

## bookmark_folder

个人收藏夹，不授予额外内容权限

| 字段 | 说明 |
| --- | --- |
| id | 个人收藏夹主键 |
| user_id | 收藏夹所有者 |
| name | 收藏夹名称 |
| created_at | 创建时间，UTC |

## capsule_entry

时间胶囊内已封存的文字内容

| 字段 | 说明 |
| --- | --- |
| id | 胶囊封存内容主键 |
| capsule_id | 所属时间胶囊主键 |
| author_id | 内容作者用户主键 |
| body | 胶囊中已封存的文字，开启前按封存权限读取 |
| sealed_at | 内容封存时间，UTC |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |

## capsule_notice

时间胶囊邀请与到期的站内提醒

| 字段 | 说明 |
| --- | --- |
| id | 胶囊通知主键 |
| capsule_id | 所属时间胶囊主键 |
| user_id | 胶囊通知接收者用户主键 |
| kind | 胶囊通知类型：INVITED 获邀、OPENED 已开启 |
| created_at | 创建时间，UTC |
| read_at | 本人阅读时间，UTC；为空表示未读 |

## capsule_participant

时间胶囊参与者与封存权限

| 字段 | 说明 |
| --- | --- |
| capsule_id | 所属时间胶囊主键 |
| user_id | 关联用户主键 |
| member_id | 关联当前圈子成员关系主键 |
| can_write | 是否允许向胶囊封存内容 |

## checklist_item

圈子共享清单的事项、认领与完成记录

| 字段 | 说明 |
| --- | --- |
| id | 清单事项主键 |
| list_id | 所属共享清单主键 |
| creator_id | 创建者用户主键 |
| title | 标题，按纯文本处理 |
| note | 补充说明，按纯文本处理 |
| due_on | 约定归还日期，按北京时间日历 |
| assignee_member_id | 事项认领者的当前圈子成员关系主键，未认领为空 |
| status | 事项状态：OPEN 待完成、DONE 已完成 |
| completed_at | 完成时间，UTC |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| deleted | 是否已逻辑删除 |
| memory_post_id | 事项转换生成的共同回忆主键 |
| memory_hash | 事项转为共同回忆时的内容指纹，防止冲突重试 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## circle

用户自定义的私密圈子

| 字段 | 说明 |
| --- | --- |
| id | 圈子主键 |
| name | 圈子名称，由用户自定义 |
| description | 圈子介绍 |
| cover_key | 圈子封面资源标识 |
| owner_id | 当前圈主用户主键 |
| visibility | 圈子可见性，当前仅 PRIVATE 私密圈 |
| created_at | 圈子创建时间，UTC |
| status | 圈子状态：ACTIVE 正常、ARCHIVED 已归档 |
| archived_at | 圈子归档时间，UTC；正常圈子为空 |
| announcement | 圈内公告，仅圈主和管理员维护，纯文本展示 |
| cover_media_id | 自定义封面图片标识，仅当前圈子成员可读 |
| cover_position | 封面垂直焦点，0 至 100 |
| theme | 圈子主题 forest sea sunset dusk |

## circle_activity

仅当前圈友可读的聚会和出游活动，独立于评论通知互动编号

| 字段 | 说明 |
| --- | --- |
| id | 圈内活动主键 |
| circle_id | 所属圈子主键 |
| creator_id | 创建者用户主键 |
| title | 标题，按纯文本处理 |
| description | 说明，按纯文本处理 |
| starts_at | 活动开始时间，UTC，界面按北京时间展示 |
| ends_at | 活动预计结束时间，UTC |
| location | 自愿填写的地点描述 |
| status | 活动状态：PLANNED 计划中、COMPLETED 已完成、CANCELLED 已取消 |
| cancel_reason | 活动取消原因 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 初次创建内容散列，防止复用幂等键造成重复或歧义 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |
| registration_deadline | 报名截止时间，UTC；为空时按活动规则处理 |

## circle_anniversary

圈子纪念日与周年回顾

| 字段 | 说明 |
| --- | --- |
| id | 圈子纪念日主键 |
| circle_id | 所属圈子主键 |
| creator_id | 创建者用户主键 |
| title | 标题，按纯文本处理 |
| description | 说明，按纯文本处理 |
| occurred_on | 事情实际发生日期 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## circle_checklist

圈内共享事项清单

| 字段 | 说明 |
| --- | --- |
| id | 共享清单主键 |
| circle_id | 所属圈子主键 |
| creator_id | 创建者用户主键 |
| title | 标题，按纯文本处理 |
| description | 说明，按纯文本处理 |
| category | 清单分类：WISH 心愿、PREPARATION 筹备 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| deleted | 是否已逻辑删除 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## circle_file

圈子文件库的文件条目与当前版本

| 字段 | 说明 |
| --- | --- |
| id | 圈子文件主键 |
| circle_id | 所属圈子主键 |
| creator_id | 创建者用户主键 |
| title | 标题，按纯文本处理 |
| category | 文件分类：ITINERARY 行程、GUIDE 攻略、RECEIPT 票据、REFERENCE 资料 |
| description | 说明，按纯文本处理 |
| post_id | 关联主记录主键 |
| activity_id | 关联圈内活动主键 |
| current_version | 当前文件版本号 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| deleted | 是否已逻辑删除 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## circle_file_version

圈子文件的不可覆盖历史版本与私有存储信息

| 字段 | 说明 |
| --- | --- |
| id | 文件版本主键 |
| file_id | 所属圈子文件主键 |
| version_number | 不可覆盖的文件版本序号 |
| uploader_id | 上传者用户主键 |
| original_filename | 清理后的原始文件名，仅用于展示和下载 |
| storage_key | 私有文件存储标识，不直接暴露真实路径 |
| content_type | 文件 MIME 类型 |
| file_size | 文件大小，字节 |
| sha256 | 文件内容的 SHA-256 摘要 |
| note | 补充说明，按纯文本处理 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |

## circle_footprint

圈子共同足迹与自愿填写的位置故事

| 字段 | 说明 |
| --- | --- |
| id | 圈子足迹主键 |
| circle_id | 所属圈子主键 |
| creator_id | 创建者用户主键 |
| title | 标题，按纯文本处理 |
| story | 故事正文，按纯文本处理 |
| label | 自愿填写的地点标签 |
| precision_level | 地点精度：CITY 城市、AREA 区域、PLACE 地点 |
| latitude | 纬度，按精度设置保存 |
| longitude | 经度，按精度设置保存 |
| occurred_on | 事情实际发生日期 |
| post_id | 关联主记录主键 |
| activity_id | 关联圈内活动主键 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## circle_footprint_route

圈子共同足迹路线

| 字段 | 说明 |
| --- | --- |
| id | 足迹路线主键 |
| circle_id | 所属圈子主键 |
| creator_id | 创建者用户主键 |
| title | 标题，按纯文本处理 |
| description | 说明，按纯文本处理 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## circle_footprint_route_stop

足迹路线中的有序地点

| 字段 | 说明 |
| --- | --- |
| id | 路线站点主键 |
| route_id | 所属足迹路线主键 |
| footprint_id | 关联足迹主键 |
| position | 排列位置 |

## circle_introduction

圈子成员自愿发布的自我介绍

| 字段 | 说明 |
| --- | --- |
| id | 圈友介绍主键 |
| circle_id | 所属圈子主键 |
| member_id | 关联当前圈子成员关系主键 |
| name | 本人希望在该圈展示的称呼 |
| relationship | 本人填写的圈内关系说明 |
| about | 自愿填写的个人介绍 |
| interests | 用户自愿填写的兴趣 |
| published | 是否由本人主动发布 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| updated_at | 最近更新时间，UTC |

## circle_invite

圈子邀请链接及有效期

| 字段 | 说明 |
| --- | --- |
| id | 邀请主键 |
| circle_id | 邀请加入的圈子主键 |
| created_by | 创建邀请的用户主键 |
| token_hash | 邀请令牌的 SHA-256 散列，不保存原始令牌 |
| expires_at | 邀请到期时间，UTC |
| max_uses | 邀请最多可被新成员使用的次数 |
| use_count | 已经成功加入的新成员次数 |
| revoked | 是否已撤销，撤销后不可再加入 |
| used_by | 成功消费单次邀请的账号，旧链接不推测历史消费人 |

## circle_join_request

单次邀请的入圈申请，批准之前不产生圈子成员身份

| 字段 | 说明 |
| --- | --- |
| id | 入圈申请主键 |
| circle_id | 所属圈子主键 |
| invite_id | 申请所使用的邀请主键 |
| applicant_id | 申请入圈的用户主键 |
| message | 申请留言，纯文本 |
| status | 申请状态：PENDING 待审、APPROVED 已批准、REJECTED 已拒绝、WITHDRAWN 已撤回、CANCELLED 已取消、EXPIRED 已过期 |
| reviewer_id | 审核者用户主键 |
| review_note | 审核处理说明 |
| created_at | 创建时间，UTC |
| resolved_at | 申请处理时间，UTC |
| result_read_at | 申请人阅读处理结果的时间，UTC |

## circle_member

圈子成员及其角色

| 字段 | 说明 |
| --- | --- |
| id | 成员关系主键 |
| circle_id | 所属圈子主键 |
| user_id | 成员用户主键，与圈子组成唯一关系 |
| role | 成员角色：OWNER 圈主、ADMIN 管理员、MEMBER 普通成员 |
| joined_at | 加入圈子的时间，UTC |
| sort_order | 成员个人圈子顺序 |
| pinned | 成员个人置顶 |
| inactivity_snoozed_until | 个人长期未更新提示暂缓至 UTC |

## circle_member_action

圈子成员角色、移除、退出和圈主转让的操作审计

| 字段 | 说明 |
| --- | --- |
| id | 成员操作审计主键 |
| circle_id | 所属圈子主键 |
| actor_id | 执行操作的用户主键 |
| member_id | 被操作成员的用户主键，关联 app_user.id |
| action | 成员操作：ROLE_CHANGED 角色调整、MEMBER_REMOVED 移除、MEMBER_LEFT 退出、OWNER_TRANSFERRED 转让圈主 |
| reason | 原因说明 |
| created_at | 创建时间，UTC |

## circle_notification_mute

按当前成员关系保存的圈子免打扰设置

| 字段 | 说明 |
| --- | --- |
| id | 圈子免打扰配置主键 |
| member_id | 关联当前圈子成员关系主键 |
| user_id | 关联用户主键 |
| circle_id | 所属圈子主键 |
| muted_until | 圈子免打扰截止时间，UTC；为空表示持续免打扰 |

## circle_poll

圈内投票主题与参与规则

| 字段 | 说明 |
| --- | --- |
| id | 圈内投票主键 |
| circle_id | 所属圈子主键 |
| creator_id | 创建者用户主键 |
| question | 投票问题，纯文本 |
| multiple | 是否允许多选 |
| closes_at | 投票截止时间，UTC |
| allow_change | 是否允许在截止前修改投票 |
| results_visibility | 投票结果可见规则：ALWAYS 始终、AFTER_VOTE 投票后、AFTER_CLOSE 截止后 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |

## circle_welcome

圈子欢迎页与相处约定

| 字段 | 说明 |
| --- | --- |
| circle_id | 欢迎页所属圈子主键，每圈一份 |
| title | 标题，按纯文本处理 |
| introduction | 圈子欢迎介绍，纯文本 |
| relationships | 圈子关系背景说明，纯文本 |
| conventions | 圈子成员约定，纯文本 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| updated_at | 最近更新时间，UTC |

## circle_welcome_feature

圈子欢迎页精选回忆及展示顺序

| 字段 | 说明 |
| --- | --- |
| id | 欢迎页精选记录主键 |
| circle_id | 所属圈子主键 |
| post_id | 关联主记录主键 |
| note | 补充说明，按纯文本处理 |
| position_index | 展示顺序 |

## comment_entry

围绕主记录的聊天评论

| 字段 | 说明 |
| --- | --- |
| id | 评论主键 |
| post_id | 评论所属主记录 |
| author_id | 评论作者用户主键 |
| body | 评论纯文本正文 |
| created_at | 评论发布时间，UTC |
| revision | 评论修订号，仅原作者可以编辑 |
| updated_at | 评论最近编辑时间，未编辑为空 |
| moderation_hidden | 评论是否被审核隐藏 |
| reply_to_comment_id | 直接回复的评论主键 |
| thread_root_id | 讨论串最初评论主键 |

## content_mention

记录、评论和共同补充中的用户提及关系

| 字段 | 说明 |
| --- | --- |
| id | 用户提及关系主键 |
| post_id | 关联主记录主键 |
| target_type | 提及来源类型：POST 主记录、COMMENT 评论、CONTRIBUTION 共同补充 |
| activity_id | 提及来源主键，由 target_type 区分记录、评论或共同补充；不是聚会活动主键 |
| user_id | 关联用户主键 |

## content_report

受原内容权限保护的举报及首次审核处置记录

| 字段 | 说明 |
| --- | --- |
| id | 举报主键 |
| reporter_id | 举报人，仅本人和授权审核流程使用 |
| target_type | 对象类型：POST、COMMENT、CONTRIBUTION |
| target_id | 被举报对象主键，不复制内容快照 |
| post_id | 原主记录主键，删除后保留关联编号 |
| circle_id | 私密举报的原圈子，公开举报为空且不授予圈内权限 |
| target_author_id | 被举报作者，用于审核回避 |
| reason | 固定原因：SPAM、HARASSMENT、PRIVACY、OTHER |
| details | 举报人主动填写的说明 |
| status | 状态：PENDING 待处理、ACTIONED 已隐藏、DISMISSED 已驳回 |
| created_at | 举报提交时间，UTC |
| reviewer_id | 实际审核用户，来自服务端授权 |
| reviewed_at | 审核完成时间，UTC |
| review_note | 审核处置意见，只允许首次处置填写 |
| public_token | 公开举报的原分享令牌，撤回后不再提供原文 |

## content_write_operation

离线同步与发布的事务回执，按账号隔离操作标识

| 字段 | 说明 |
| --- | --- |
| id | 幂等写入回执主键 |
| author_id | 内容作者用户主键 |
| request_key | 客户端提供的幂等请求标识 |
| operation | 幂等写入操作类型 |
| fingerprint | 请求内容指纹，用于识别相同操作与冲突重试 |
| result_id | 幂等写入返回的结果主键 |
| created_at | 创建时间，UTC |

## contribution

朋友对共同回忆补充的独立视角

| 字段 | 说明 |
| --- | --- |
| id | 补充主键 |
| post_id | 所属共同回忆主键 |
| author_id | 补充内容的原作者主键 |
| body | 补充正文，不与聊天评论混合 |
| created_at | 补充发布时间，UTC |
| revision | 共同补充修订号，仅原作者可以编辑 |
| updated_at | 共同补充最近编辑时间，未编辑为空 |
| moderation_hidden | 共同补充是否被审核隐藏，包含照片 |
| deleted | 共同补充回收站软删除标记 |

## direct_conversation

两位用户之间的私信会话与消息请求状态

| 字段 | 说明 |
| --- | --- |
| id | 私信会话主键 |
| lower_user_id | 会话双方中较小的用户主键，用于规范唯一用户对 |
| upper_user_id | 会话双方中较大的用户主键，用于规范唯一用户对 |
| requester_id | 发起私信消息请求的用户主键 |
| status | 私信状态：PENDING 待接受、ACCEPTED 已接受、DECLINED 已谢绝、REFUSED 已拒绝 |
| lower_read_id | 较小用户主键一方已读到的消息主键，初始为零 |
| upper_read_id | 较大用户主键一方已读到的消息主键，初始为零 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## direct_message

私信会话中的文本消息

| 字段 | 说明 |
| --- | --- |
| id | 私信消息主键 |
| conversation_id | 所属私信会话主键 |
| sender_id | 私信发送者用户主键 |
| body | 正文，按纯文本处理 |
| request_key | 客户端提供的幂等请求标识 |
| removed | 是否已移除该消息内容 |
| created_at | 创建时间，UTC |

## direct_message_report

私信举报、内容快照与审核记录

| 字段 | 说明 |
| --- | --- |
| id | 私信举报主键 |
| reporter_id | 举报者用户主键 |
| message_id | 被举报私信消息主键 |
| target_user_id | 被举报用户主键 |
| body_snapshot | 举报时保存的消息正文快照 |
| reason | 举报类别：SPAM 垃圾信息、HARASSMENT 骚扰、PRIVACY 隐私、OTHER 其他 |
| details | 举报补充说明 |
| status | 举报状态：PENDING 待审核、ACTIONED 已处置、DISMISSED 已驳回 |
| created_at | 创建时间，UTC |
| reviewer_id | 审核者用户主键 |
| reviewed_at | 审核时间，UTC |
| review_note | 审核处理说明 |

## discovery_entry

经作者明确公开授权的发现页记录索引

| 字段 | 说明 |
| --- | --- |
| id | 发现页索引主键 |
| post_id | 关联主记录主键 |
| tags | 用户自愿填写的标签 |
| created_at | 创建时间，UTC |

## draft_collaboration

显式邀请圈友共同编辑的草稿会话

| 字段 | 说明 |
| --- | --- |
| id | 多人协作会话主键 |
| draft_id | 作者私有云端草稿 |
| author_id | 最终审阅和发布者 |
| circle_id | 协作期间的目标私密圈子 |
| created_at | 创建时间，UTC |

## draft_collaboration_section

旅行、聚会或共同故事的独立认领分段

| 字段 | 说明 |
| --- | --- |
| id | 协作分段主键 |
| collaboration_id | 协作会话 |
| title | 分段标题 |
| body | 分段正文 |
| claimant_id | 认领者；空表示未认领 |
| status | OPEN 未认领、CLAIMED 已认领、COMPLETED 已完成 |
| revision | 分段乐观锁修订号 |
| created_at | 创建时间，UTC |
| updated_at | 更新时间，UTC |

## draft_collaboration_suggestion

建议独立留存，仅草稿作者可以裁决

| 字段 | 说明 |
| --- | --- |
| id | 修改建议主键 |
| collaboration_id | 协作会话 |
| section_id | 建议所属分段 |
| author_id | 建议提交人 |
| proposed_body | 完整替换正文 |
| note | 建议说明 |
| base_section_revision | 提交建议时分段修订号，避免采纳过期内容 |
| status | PENDING 待审、ACCEPTED 已采纳、REJECTED 已驳回 |
| revision | 建议裁决修订号 |
| decided_at | 作者裁决时间，UTC |
| created_at | 提交时间，UTC |

## draft_collaborator

协作者白名单；读取还需验证仍为当前圈成员

| 字段 | 说明 |
| --- | --- |
| id | 受邀协作者关系主键 |
| collaboration_id | 协作会话 |
| user_id | 明确受邀的用户 |
| invited_at | 邀请时间，UTC |

## draft_media

服务端私有草稿的图片引用，不属于公开动态

| 字段 | 说明 |
| --- | --- |
| id | 草稿图片关系主键 |
| draft_id | 所属私人草稿 |
| media_id | 仅能关联一份草稿的本人待发布图片 |
| created_at | 草稿图片关联时间，UTC |

## gathering_ledger

圈内聚会与出游的费用账本

| 字段 | 说明 |
| --- | --- |
| id | 聚会账本主键 |
| circle_id | 所属圈子主键 |
| creator_id | 创建者用户主键 |
| title | 标题，按纯文本处理 |
| description | 说明，按纯文本处理 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## homepage_preference

用户个人首页的圈子、类型和密度偏好

| 字段 | 说明 |
| --- | --- |
| user_id | 首页偏好所属用户主键 |
| favorite_circle_ids | 首页常用圈子标识列表，JSON |
| circle_id | 本人首页当前圈子筛选，未指定为空 |
| kind | 首页类型筛选：ALL 全部、NOTE 日常、MEMORY 回忆、PHOTOS 照片 |
| density | 首页展示密度：COMPACT 紧凑、LARGE 大图 |
| updated_at | 最近更新时间，UTC |

## homepage_recent_visit

用户本人最近浏览的记录

| 字段 | 说明 |
| --- | --- |
| user_id | 关联用户主键 |
| post_id | 关联主记录主键 |
| viewed_at | 最近浏览时间，UTC |

## join_request_read

圈子管理成员对入圈申请的已读记录

| 字段 | 说明 |
| --- | --- |
| member_id | 关联当前圈子成员关系主键 |
| request_id | 已读的入圈申请主键，关联 circle_join_request.id |
| read_at | 本人阅读时间，UTC |

## ledger_expense

聚会账本支出与作废留痕

| 字段 | 说明 |
| --- | --- |
| id | 账本支出主键 |
| ledger_id | 所属聚会账本主键 |
| purpose | 支出用途 |
| amount_cents | 金额，单位为人民币分，避免浮点误差 |
| payer_id | 实际垫付费用的用户主键 |
| recorded_by | 记录支出的用户主键 |
| occurred_on | 事情实际发生日期 |
| split_mode | 费用分摊方式：EQUAL 均分、CUSTOM 自定义金额 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |
| voided_by | 作废支出的用户主键 |
| voided_at | 支出作废时间，UTC |
| void_reason | 作废支出的原因 |

## ledger_expense_share

账本每笔支出的个人分摊金额

| 字段 | 说明 |
| --- | --- |
| id | 费用分摊主键 |
| ledger_id | 所属聚会账本主键 |
| expense_id | 所属账本支出主键 |
| user_id | 关联用户主键 |
| amount_cents | 金额，单位为人民币分，避免浮点误差 |

## ledger_participant

聚会账本的参与者及显示名称

| 字段 | 说明 |
| --- | --- |
| id | 账本参与者主键 |
| ledger_id | 所属聚会账本主键 |
| user_id | 关联用户主键 |
| display_name | 账本中保存的参与者显示名称 |

## ledger_settlement

聚会账本已确认还款与撤销记录

| 字段 | 说明 |
| --- | --- |
| id | 还款确认主键 |
| ledger_id | 所属聚会账本主键 |
| from_user_id | 还款付款方用户主键 |
| to_user_id | 还款收款方用户主键 |
| amount_cents | 金额，单位为人民币分，避免浮点误差 |
| note | 补充说明，按纯文本处理 |
| confirmed_by | 确认还款的用户主键 |
| confirmed_at | 还款确认时间，UTC |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| reversed_by | 撤销还款确认的用户主键 |
| reversed_at | 撤销还款确认的时间，UTC |
| reverse_reason | 撤销还款确认的原因 |

## media_asset

受权限保护的图片元数据

| 字段 | 说明 |
| --- | --- |
| id | 媒体随机标识，不使用用户文件名作为路径 |
| owner_id | 上传者用户主键 |
| post_id | 关联主记录，未发布上传时为空 |
| contribution_id | 关联补充主键，主记录图片时为空 |
| storage_key | 私有存储中的文件标识 |
| content_type | 重新编码后的图片 MIME 类型 |
| file_size | 重新编码后的文件大小，字节 |
| width | 图片宽度，像素 |
| height | 图片高度，像素 |
| created_at | 上传时间，UTC |
| cover_circle_id | 归属封面圈子，不作为帖子或草稿图片复用 |
| avatar_user_id | 头像独占本人账号，不能绑定记录草稿封面 |
| profile_cover_user_id | 独占个人封面，不能绑定其他内容 |
| caption | 照片说明 |
| sort_index | 主记录或补充内的照片顺序 |
| capsule_entry_id | 关联时间胶囊封存内容主键 |
| memory_call_submission_id | 关联回忆征集投稿主键 |

## memory_book

个人或圈子的回忆册及编辑状态

| 字段 | 说明 |
| --- | --- |
| id | 回忆册主键 |
| owner_id | 所有者用户主键 |
| circle_id | 所属圈子主键 |
| kind | 回忆册类型：MONTHLY 月度、YEARLY 年度、TOPIC 主题 |
| title | 标题，按纯文本处理 |
| description | 说明，按纯文本处理 |
| from_date | 回忆册收录起始日期 |
| to_date | 回忆册收录结束日期 |
| cover_media_id | 回忆册封面图片标识 |
| status | 回忆册状态：DRAFT 草稿、SAVED 已保存、SHARED 已分享 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## memory_book_entry

回忆册选入记录的文字快照与章节顺序

| 字段 | 说明 |
| --- | --- |
| id | 回忆册条目主键 |
| book_id | 所属回忆册主键 |
| post_id | 关联主记录主键 |
| source_revision | 获选或授权时来源内容的修订号 |
| title | 标题，按纯文本处理 |
| body | 正文，按纯文本处理 |
| chapter | 回忆册章节名称 |
| media_ids | 收录图片标识列表，JSON |
| sort_order | 展示顺序 |

## memory_book_invitation

回忆册明确邀请的投稿者

| 字段 | 说明 |
| --- | --- |
| book_id | 所属回忆册主键 |
| user_id | 关联用户主键 |
| created_at | 创建时间，UTC |

## memory_book_submission

回忆册投稿及所有者的审阅结果

| 字段 | 说明 |
| --- | --- |
| id | 回忆册投稿主键 |
| book_id | 所属回忆册主键 |
| post_id | 关联主记录主键 |
| author_id | 内容作者用户主键 |
| source_revision | 获选或授权时来源内容的修订号 |
| status | 投稿状态：PENDING 待审、ACCEPTED 已采纳、REJECTED 已驳回、WITHDRAWN 已撤回 |
| entry_id | 采纳投稿后生成的回忆册条目主键 |
| created_at | 创建时间，UTC |

## memory_call

圈内共同回忆征集与揭晓安排

| 字段 | 说明 |
| --- | --- |
| id | 回忆征集主键 |
| circle_id | 所属圈子主键 |
| organizer_id | 征集发起者用户主键 |
| title | 标题，按纯文本处理 |
| prompt | 内容提示，按纯文本展示 |
| deadline | 征集截止时间，UTC |
| reveal_mode | 征集可见模式：IMMEDIATE 即时可见、SEALED 揭晓前封存 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| created_at | 创建时间，UTC |
| closed_at | 征集关闭时间，UTC |
| revealed_at | 实际揭晓时间，UTC |
| result_post_id | 征集整理发布后生成的共同回忆主键 |

## memory_call_submission

圈友提交的回忆征集内容及汇编选择

| 字段 | 说明 |
| --- | --- |
| id | 征集投稿主键 |
| call_id | 所属回忆征集主键 |
| author_id | 内容作者用户主键 |
| body | 正文，按纯文本处理 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |
| selected | 是否已被组织者选入汇编 |
| contribution_id | 关联共同补充主键 |

## memory_game

圈内猜照片与故事配对的回忆小游戏

| 字段 | 说明 |
| --- | --- |
| id | 回忆小游戏主键 |
| circle_id | 所属圈子主键 |
| creator_id | 创建者用户主键 |
| kind | 小游戏类型：PHOTO_GUESS 猜照片、STORY_MATCH 故事配对 |
| title | 标题，按纯文本处理 |
| prompt | 内容提示，按纯文本展示 |
| reveal_at | 计划揭晓时间，UTC |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |
| revealed_at | 实际揭晓时间，UTC |

## memory_game_item

回忆小游戏题目、答案与来源内容

| 字段 | 说明 |
| --- | --- |
| id | 小游戏题目主键 |
| game_id | 所属回忆小游戏主键 |
| position | 排列位置 |
| source_post_id | 题目引用的来源记录主键 |
| media_id | 关联受权限保护的图片标识 |
| clue | 展示给答题者的题目线索 |
| target | 题目待匹配的目标内容 |
| answer | 题目正确答案 |
| story | 故事正文，按纯文本处理 |
| preview_percent | 猜照片题目在揭晓前的预览比例 |

## memory_game_submission

回忆小游戏的个人答卷与得分

| 字段 | 说明 |
| --- | --- |
| id | 小游戏答卷主键 |
| game_id | 所属回忆小游戏主键 |
| user_id | 关联用户主键 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| answers | 用户提交的答案集合，JSON |
| score | 答卷得分 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## memory_voice_daily_quota

用户每日回忆语音上传累计，不随录音删除重置

| 字段 | 说明 |
| --- | --- |
| author_id | 内容作者用户主键 |
| quota_date | 语音上传配额统计日期，按北京时间日历 |
| uploads | 当日累计上传次数，不因删除内容而减少 |

## memory_voice_memo

共同回忆及补充的受权限保护语音内容

| 字段 | 说明 |
| --- | --- |
| id | 回忆语音主键 |
| post_id | 关联主记录主键 |
| contribution_id | 关联共同补充主键 |
| author_id | 内容作者用户主键 |
| target_key | 语音目标去重标识，区分主记录与共同补充 |
| content_type | 文件 MIME 类型 |
| file_size | 文件大小，字节 |
| audio_data | 语音文件字节，由内容权限控制读取 |
| created_at | 创建时间，UTC |

## mood_journal

用户私有的每日心情与生活片段

| 字段 | 说明 |
| --- | --- |
| id | 心情日记主键 |
| user_id | 私有心情日记所属用户主键 |
| entry_date | 心情日记日期，按北京时间日历 |
| mood | 用户选择的心情标识 |
| reason | 原因说明 |
| activity | 当天记录的活动片段 |
| song | 当天记录的歌曲 |
| book | 当天记录的书籍 |
| story_post_id | 关联的一篇本人记录主键 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## mood_journal_share

心情日记向指定圈子的逐项分享授权

| 字段 | 说明 |
| --- | --- |
| id | 心情分享授权主键 |
| journal_id | 关联私有心情日记主键 |
| circle_id | 所属圈子主键 |
| author_id | 内容作者用户主键 |
| include_reason | 分享时是否包含心情原因 |
| include_activity | 分享时是否包含活动片段 |
| include_song | 分享时是否包含歌曲 |
| include_book | 分享时是否包含书籍 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## notification_delivery

邮件通知已发送事件的幂等回执

| 字段 | 说明 |
| --- | --- |
| id | 邮件发送回执主键 |
| user_id | 关联用户主键 |
| event_key | 通知事件去重标识 |
| sent_at | 邮件成功发送时间，UTC |

## notification_entry

评论与共同补充产生的站内通知

| 字段 | 说明 |
| --- | --- |
| id | 通知主键 |
| user_id | 接收通知的用户主键 |
| actor_id | 触发通知的用户主键 |
| post_id | 关联记录，读取时仍需核对可见权限 |
| kind | 通知类型：COMMENT 评论、CONTRIBUTION 共同补充 |
| body | 通知内容摘要 |
| read_at | 读完通知的时间，为空表示未读 |
| created_at | 通知生成时间，UTC |
| activity_id | 触发通知的评论或共同补充主键，精准控制通知可见性 |
| target_type | 通知指向的记录、评论或共同补充类型 |

## notification_preference

用户通知类别、渠道、免打扰与邮件订阅偏好

| 字段 | 说明 |
| --- | --- |
| user_id | 通知设置所属用户主键 |
| comment_enabled | 是否接收评论类别通知 |
| reply_enabled | 是否接收回复类别通知 |
| mention_enabled | 是否接收提及类别通知 |
| contribution_enabled | 是否接收共同补充类别通知 |
| activity_enabled | 是否接收活动类别通知 |
| anniversary_enabled | 是否接收纪念日类别通知 |
| in_app_enabled | 是否开启互动站内通知 |
| email_enabled | 是否明确开启互动邮件订阅 |
| announcement_in_app | 是否接收站点公告的站内提醒 |
| announcement_email | 是否明确开启公告邮件订阅 |
| quiet_enabled | 是否启用免打扰时间段 |
| quiet_start | 免打扰开始时刻，HH:mm |
| quiet_end | 免打扰结束时刻，HH:mm |
| time_zone | 免打扰使用的 IANA 时区名称 |
| repeat_minutes | 同类邮件通知最小重复间隔，分钟 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| subscribed_address | 用户明确订阅时绑定的已验证邮箱 |
| subscribed_at | 邮件订阅确认时间，UTC |
| last_emailed_at | 最近成功发送邮件的时间，UTC |
| last_email_attempt_at | 最近尝试发送邮件的时间，UTC |
| subscribed_verified_at | 订阅时对应邮箱的验证时间，UTC |
| response_subscribed_at | 互动类邮件单独订阅确认时间，UTC |
| announcement_subscribed_at | 公告类邮件单独订阅确认时间，UTC |

## occasion_notice

聚会活动与纪念日的站内通知

| 字段 | 说明 |
| --- | --- |
| id | 活动纪念日通知主键 |
| member_id | 关联当前圈子成员关系主键 |
| actor_id | 执行操作的用户主键 |
| activity_id | 关联圈内活动主键 |
| anniversary_id | 关联纪念日主键 |
| dedupe_key | 通知去重键 |
| kind | 活动通知类型，包括报名响应、变更、取消、活动提醒和纪念日提醒 |
| body | 正文，按纯文本处理 |
| read_at | 本人阅读时间，UTC；为空表示未读 |
| created_at | 创建时间，UTC |

## occasion_reminder

圈子成员个人设置的活动与纪念日提醒

| 字段 | 说明 |
| --- | --- |
| id | 个人事项提醒主键 |
| member_id | 关联当前圈子成员关系主键 |
| activity_id | 关联圈内活动主键 |
| anniversary_id | 关联纪念日主键 |
| enabled | 是否启用 |
| minutes_before | 提前提醒的分钟数 |
| last_occurrence | 最近已处理的提醒发生标识，用于防止重复通知 |

## personal_export_consent

共同补充作者授予指定用户的版本级导出授权

| 字段 | 说明 |
| --- | --- |
| contribution_id | 关联共同补充主键 |
| grantee_id | 获准导出的用户主键 |
| source_revision | 获选或授权时来源内容的修订号 |
| granted_at | 导出授权时间，UTC |

## personal_recent_search

用户本人最近使用的搜索关键词

| 字段 | 说明 |
| --- | --- |
| id | 个人搜索记录主键 |
| user_id | 关联用户主键 |
| keyword | 本人搜索关键词 |

## photo_group_story

照片背后的合影故事

| 字段 | 说明 |
| --- | --- |
| media_id | 关联受权限保护的图片标识 |
| post_id | 关联主记录主键 |
| contribution_id | 关联共同补充主键 |
| story | 故事正文，按纯文本处理 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| updated_at | 最近更新时间，UTC |

## photo_person_tag

照片中的人物标记及圈友确认状态

| 字段 | 说明 |
| --- | --- |
| id | 照片人物标记主键 |
| media_id | 关联受权限保护的图片标识 |
| post_id | 关联主记录主键 |
| contribution_id | 关联共同补充主键 |
| member_id | 关联当前圈子成员关系主键 |
| creator_id | 创建者用户主键 |
| person_key | 同一照片内人物去重标识 |
| name | 名称 |
| position_x | 人物标记横坐标，范围 0 至 10000，对应照片宽度比例 |
| position_y | 人物标记纵坐标，范围 0 至 10000，对应照片高度比例 |
| state | 人物标记状态：NAMED 自填称呼、PENDING 待本人确认、CONFIRMED 本人已确认 |
| created_at | 创建时间，UTC |

## poll_ballot

圈子当前成员的一份投票答卷

| 字段 | 说明 |
| --- | --- |
| id | 投票答卷主键 |
| poll_id | 所属圈内投票主键 |
| member_id | 关联当前圈子成员关系主键 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## poll_choice

投票答卷中选中的选项

| 字段 | 说明 |
| --- | --- |
| id | 答卷选择关系主键 |
| ballot_id | 所属投票答卷主键 |
| option_id | 选中的投票选项主键 |

## poll_option

圈内投票的候选选项与顺序

| 字段 | 说明 |
| --- | --- |
| id | 投票选项主键 |
| poll_id | 所属圈内投票主键 |
| label | 展示标签 |
| position | 排列位置 |

## post

日常分享与多人共同回忆的主记录

| 字段 | 说明 |
| --- | --- |
| id | 记录主键 |
| author_id | 发起记录的用户主键 |
| circle_id | 所属圈子主键，仅自己可见时为空 |
| kind | 记录类型：NOTE 日常、MEMORY 共同回忆 |
| visibility | 可见范围：SELF 仅作者、CIRCLE 仅圈内成员 |
| title | 记录标题，共同回忆必须填写 |
| body | 记录正文，作为纯文本展示 |
| occurred_on | 事情实际发生的日期，可为空 |
| time_label | 模糊时间描述，例如某个夏天 |
| location | 用户自愿填写的地点描述 |
| link_url | 外部 HTTP 或 HTTPS 链接 |
| created_at | 记录发布时间，UTC，与事情发生日期分开 |
| updated_at | 记录最近更新时间，UTC |
| revision | 内容修订号，编辑使用乐观锁防止覆盖 |
| moderation_hidden | 是否被审核隐藏，隐藏后正文及附件不可读 |
| deleted | 回收站软删除标记 |
| pin_position | 圈内记录置顶顺序，未置顶为空 |

## post_draft

个人服务端草稿，不出现在圈子或其他人的动态中

| 字段 | 说明 |
| --- | --- |
| id | 个人草稿主键 |
| author_id | 草稿作者，只有本人可见 |
| circle_id | 准备发布到的圈子，仅自己可见时为空 |
| kind | 准备发布的类型：NOTE 日常、MEMORY 共同回忆 |
| visibility | 准备发布的范围：SELF 或 CIRCLE，草稿本身始终仅本人可见 |
| title | 未发布标题，允许未填写 |
| body | 未发布正文，允许未填写 |
| occurred_on | 事情发生日期 |
| time_label | 模糊时间描述 |
| location | 自愿填写的地点 |
| link_url | 未发布的外部链接 |
| revision | 草稿版本，避免多个浏览器互相覆盖 |
| created_at | 草稿创建时间，UTC |
| updated_at | 草稿最后保存时间，UTC |
| mention_user_ids | 草稿中明确提及的用户标识列表，JSON |

## post_publication

指定版本的主动公开分享授权，原隐私范围保持不变

| 字段 | 说明 |
| --- | --- |
| post_id | 作者主动确认公开的主记录主键 |
| token | 随机公开令牌，撤回后重新分享必须更换 |
| revision | 作者预览并确认的主记录版本 |
| include_time | 是否公开发生日期和模糊时间描述 |
| include_location | 是否公开作者填写的地点 |
| include_link | 是否公开作者填写的外部链接 |
| published_at | 明确确认分享的时间，UTC |

## post_reaction

用户对记录的喜欢关系

| 字段 | 说明 |
| --- | --- |
| id | 喜欢关系主键 |
| user_id | 喜欢该记录的用户主键 |
| post_id | 被喜欢的记录主键，与用户组成唯一关系 |
| created_at | 喜欢时间，UTC |

## public_social_activity

用户明确发布的公开社交活动

| 字段 | 说明 |
| --- | --- |
| id | 公开活动主键 |
| activity_key | 公开活动的随机访问标识 |
| author_id | 内容作者用户主键 |
| title | 标题，按纯文本处理 |
| description | 说明，按纯文本处理 |
| starts_at | 开始时间，UTC |
| ends_at | 结束时间，UTC |
| location | 自愿填写的地点描述 |
| tags | 用户自愿填写的标签 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| active | 是否仍对外开放 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |

## record_deletion

记录及共同补充的删除来源与三十天恢复期限

| 字段 | 说明 |
| --- | --- |
| id | 回收站删除来源主键 |
| post_id | 关联主记录主键 |
| contribution_id | 关联共同补充主键 |
| target_type | 回收站目标类型：POST 主记录、CONTRIBUTION 共同补充 |
| target_id | 业务目标主键，含义由目标类型决定 |
| author_id | 内容作者用户主键 |
| deleted_by | 执行删除的用户主键 |
| reason | 删除来源：AUTHOR 作者删除、MANAGER 管理员移除 |
| deleted_at | 删除时间，UTC |
| purge_after | 允许永久清理的时间，UTC |

## record_file_cleanup

到期清理后待删除的无引用图片，失败可重试

| 字段 | 说明 |
| --- | --- |
| storage_key | 等待清理且无有效引用的私有图片存储标识 |
| created_at | 创建时间，UTC |
| attempts | 文件清理已尝试次数 |

## record_revision

按作者保存的文字版本，不改变原内容的成员权限

| 字段 | 说明 |
| --- | --- |
| id | 文字历史版本主键 |
| post_id | 关联主记录主键 |
| contribution_id | 关联共同补充主键 |
| target_type | 文字版本来源类型：POST 主记录、CONTRIBUTION 共同补充 |
| target_id | 业务目标主键，含义由目标类型决定 |
| author_id | 内容作者用户主键 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| title | 标题，按纯文本处理 |
| body | 正文，按纯文本处理 |
| occurred_on | 事情实际发生日期 |
| time_label | 模糊的事情发生时间描述 |
| location | 自愿填写的地点描述 |
| link_url | 外部 HTTP 或 HTTPS 链接 |
| changed_at | 文字版本变更时间，UTC |
| change_kind | 文字版本变更类型 |
| restored_from_id | 恢复操作所依据的历史版本主键 |

## shared_item

圈内共享物品与当前保管人

| 字段 | 说明 |
| --- | --- |
| id | 共享物品主键 |
| circle_id | 所属圈子主键 |
| owner_id | 所有者用户主键 |
| custodian_id | 当前物品保管人用户主键 |
| name | 名称 |
| description | 说明，按纯文本处理 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| deleted | 是否已逻辑删除 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## shared_item_handover

共享物品借出、归还及延期的交接留痕

| 字段 | 说明 |
| --- | --- |
| id | 物品交接主键 |
| loan_id | 所属借用记录主键 |
| actor_id | 执行操作的用户主键 |
| kind | 交接类型：OUT 借出、RETURN 归还、EXTEND 延期 |
| note | 补充说明，按纯文本处理 |
| previous_due_on | 延期前的约定归还日期 |
| due_on | 约定归还日期，按北京时间日历 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |

## shared_item_loan

共享物品的借用申请、期限与状态

| 字段 | 说明 |
| --- | --- |
| id | 物品借用主键 |
| item_id | 所属共享物品主键 |
| borrower_id | 借用者用户主键 |
| starts_on | 借用开始日期，按北京时间日历 |
| due_on | 约定归还日期，按北京时间日历 |
| note | 补充说明，按纯文本处理 |
| status | 借用状态：PENDING 待审、APPROVED 同意、REJECTED 拒绝、CANCELLED 取消、BORROWED 借出、RETURNED 归还 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## shared_item_notice

共享物品借还与到期的站内提醒

| 字段 | 说明 |
| --- | --- |
| id | 物品提醒主键 |
| loan_id | 所属借用记录主键 |
| recipient_id | 通知接收者用户主键 |
| kind | 借还提醒类型，包括申请、审批、取消、借出、归还、延期和到期 |
| event_key | 通知事件去重标识 |
| due_on | 约定归还日期，按北京时间日历 |
| read_at | 本人阅读时间，UTC；为空表示未读 |
| created_at | 创建时间，UTC |

## shared_item_photo

共享物品及交接记录的私有照片

| 字段 | 说明 |
| --- | --- |
| id | 物品照片主键 |
| item_id | 所属共享物品主键 |
| handover_id | 关联交接记录主键，物品展示照片为空 |
| uploader_id | 上传者用户主键 |
| storage_key | 私有文件存储标识，不直接暴露真实路径 |
| content_type | 文件 MIME 类型 |
| file_size | 文件大小，字节 |
| width | 图片宽度，像素 |
| height | 图片高度，像素 |
| sort_index | 照片展示顺序 |
| created_at | 创建时间，UTC |

## site_announcement

站点纯文本公告与功能时间线，不包含圈子隐私，历史补录与实际发布分开

| 字段 | 说明 |
| --- | --- |
| id | 站点公告主键 |
| creator_id | 创建者用户主键 |
| updated_by | 最近更新者用户主键 |
| title | 标题，按纯文本处理 |
| summary | 公告摘要，纯文本 |
| body | 正文，按纯文本处理 |
| kind | 公告类型：UPDATE 功能更新、NOTICE 站点通知 |
| status | 公告状态：DRAFT 草稿、PUBLISHED 已发布、WITHDRAWN 已撤回 |
| occurred_on | 事情实际发生日期 |
| published_at | 实际发布时间，UTC |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| historical | 是否为历史补录公告 |
| source_key | 历史公告来源去重标识 |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## site_feedback

用户向站点提交的问题反馈

| 字段 | 说明 |
| --- | --- |
| id | 问题反馈主键 |
| user_id | 关联用户主键 |
| category | 反馈分类：DISPLAY_ISSUE 显示问题、OPERATION_FAILURE 操作失败、FEATURE_SUGGESTION 功能建议 |
| description | 说明，按纯文本处理 |
| page_path | 反馈发生的站内页面路径 |
| screenshot_bytes | 用户主动提交并经处理的反馈截图字节 |
| status | 反馈状态：PENDING 待处理、PROCESSING 处理中、RESOLVED 已解决 |
| created_at | 创建时间，UTC |
| updated_at | 最近更新时间，UTC |

## site_feedback_message

问题反馈中的用户补充与管理员回复

| 字段 | 说明 |
| --- | --- |
| id | 反馈留言主键 |
| feedback_id | 所属问题反馈主键 |
| user_id | 关联用户主键 |
| author_role | 留言者身份：USER 用户、ADMIN 管理员 |
| body | 正文，按纯文本处理 |
| created_at | 创建时间，UTC |

## site_operations_backup

站点数据库与私有文件的成对备份任务

| 字段 | 说明 |
| --- | --- |
| id | 备份任务主键 |
| actor_id | 执行操作的用户主键 |
| status | 备份状态：QUEUED 排队、RUNNING 运行、SUCCEEDED 成功、FAILED 失败、VERIFYING 校验中、EXPIRED 到期 |
| verification | 备份完整性验证状态 |
| bytes | 备份文件总大小，字节 |
| table_count | 纳入任务的业务表数量 |
| row_count | 业务数据总行数 |
| file_count | 私有文件数量 |
| created_at | 创建时间，UTC |
| completed_at | 完成时间，UTC |
| expires_at | 到期时间，UTC |
| verified_at | 备份最近校验时间，UTC |
| result | 任务执行结果摘要，不记录敏感凭据 |

## site_operations_drill

站点备份的隔离恢复演练记录

| 字段 | 说明 |
| --- | --- |
| id | 恢复演练主键 |
| backup_id | 关联备份任务标识 |
| actor_id | 执行操作的用户主键 |
| status | 演练状态：QUEUED 排队、RUNNING 运行、SUCCEEDED 成功、FAILED 失败、EXPIRED 到期 |
| created_at | 创建时间，UTC |
| completed_at | 完成时间，UTC |
| expires_at | 到期时间，UTC |
| table_count | 纳入任务的业务表数量 |
| row_count | 业务数据总行数 |
| file_count | 私有文件数量 |
| result | 任务执行结果摘要，不记录敏感凭据 |

## site_operations_fault

经过脱敏的站点运行故障记录

| 字段 | 说明 |
| --- | --- |
| id | 运行故障主键 |
| category | 故障分类：API 接口、UPLOAD 上传、MAIL 邮件 |
| code | 脱敏后的故障代码 |
| route | 脱敏后的站内请求路径 |
| request_id | 关联请求追踪标识，不保存请求正文和凭据 |
| created_at | 创建时间，UTC |

## site_operations_settings

站点维护状态与备份保留配置

| 字段 | 说明 |
| --- | --- |
| id | 站点运维设置单例主键 |
| enabled | 是否启用站点维护限制 |
| mode | 维护模式：READ_ONLY 只读、PAUSE_UPLOADS 暂停上传、UNAVAILABLE 暂不可用 |
| message | 展示给用户的维护提示，纯文本 |
| retention_days | 备份保留天数 |
| revision | 乐观锁修订号，用于防止并发覆盖 |
| updated_at | 最近更新时间，UTC |

## social_identity

公开社交作者的随机身份标识

| 字段 | 说明 |
| --- | --- |
| user_id | 公开身份所属用户主键 |
| author_key | 公开作者随机标识，不直接暴露内部用户主键 |

## social_preference

用户的私信接收范围与公开兴趣设置

| 字段 | 说明 |
| --- | --- |
| user_id | 社交偏好所属用户主键 |
| receive_mode | 私信接收范围：REQUESTS 消息请求、CIRCLE 共同圈友、NOBODY 不接收 |
| interests | 用户自愿填写的兴趣 |

## time_capsule

个人、赠友与多人封存的时间胶囊

| 字段 | 说明 |
| --- | --- |
| id | 时间胶囊主键 |
| creator_id | 创建者用户主键 |
| circle_id | 所属圈子主键 |
| mode | 胶囊类型：SELF 个人、FRIENDS 赠友、GROUP 多人共同封存 |
| title | 标题，按纯文本处理 |
| opens_on | 胶囊开启日期，按北京时间日历 |
| opens_at | 按北京时间开启日折算的 UTC 开启时间 |
| created_at | 创建时间，UTC |
| notified_at | 胶囊到期提醒已处理时间，UTC |
| request_key | 客户端提供的幂等请求标识 |
| request_hash | 幂等请求内容散列，用于拒绝同键不同内容 |

## upload_day_usage

每日上传累计用量，不随图片或记录删除而重置

| 字段 | 说明 |
| --- | --- |
| user_id | 上传账号，删除图片不重置当天次数 |
| usage_on | 配额日期，按 UTC 自然日划分 |
| image_count | 当天成功上传的图片张数 |
| byte_count | 当天成功上传并重编码后的总字节数 |

## user_block

用户自行建立的屏蔽关系，撤销不改变反向关系

| 字段 | 说明 |
| --- | --- |
| id | 屏蔽关系主键 |
| user_id | 主动屏蔽的用户 |
| blocked_user_id | 被屏蔽的用户，双方内容互不可见 |
| created_at | 屏蔽建立时间，UTC |

