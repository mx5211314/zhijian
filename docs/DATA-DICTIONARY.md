# 数据字典

仅描述之间项目的业务表；数据库固定为 zhijian_db，测试库为 zhijian_test_db。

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
| announcement | 圈内公告，纯文本，仅圈主和管理员维护 |
| cover_media_id | 自定义封面图片标识，仅当前圈子成员可读 |
| cover_position | 封面垂直焦点，0 至 100 |
| theme | 圈子主题 forest sea sunset dusk |

## circle_member

圈子成员及其角色

| 字段 | 说明 |
| --- | --- |
| id | 成员关系主键 |
| circle_id | 所属圈子主键 |
| user_id | 成员用户主键，与圈子组成唯一关系 |
| role | 成员角色：OWNER 圈主、ADMIN 管理员、MEMBER 普通成员 |
| joined_at | 加入圈子的时间，UTC |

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

## post_reaction

用户对记录的喜欢关系

| 字段 | 说明 |
| --- | --- |
| id | 喜欢关系主键 |
| user_id | 喜欢该记录的用户主键 |
| post_id | 被喜欢的记录主键，与用户组成唯一关系 |
| created_at | 喜欢时间，UTC |

## bookmark

用户收藏的记录，收藏不授予额外查看权限

| 字段 | 说明 |
| --- | --- |
| id | 收藏关系主键 |
| user_id | 收藏者用户主键 |
| post_id | 被收藏的记录主键，与用户组成唯一关系 |
| created_at | 收藏时间，UTC |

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
| activity_id | 触发通知的评论或共同补充主键，精准控制通知可见性 |
| read_at | 读完通知的时间，为空表示未读 |
| created_at | 通知生成时间，UTC |

## account_recovery_code

账号一次性恢复码，仅展示一次并以散列保存

| 字段 | 说明 |
| --- | --- |
| id | 恢复码记录主键 |
| user_id | 恢复码所属用户主键 |
| code_hash | 高熵恢复码的 SHA-256 散列，不保存明文 |
| created_at | 恢复码生成时间，UTC |
| used_at | 恢复码使用时间，为空表示尚未使用 |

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

## draft_media

服务端私有草稿的图片引用，不属于已发布动态

| 字段 | 说明 |
| --- | --- |
| id | 草稿图片关系主键 |
| draft_id | 所属私人草稿主键 |
| media_id | 仅能关联一份草稿的本人待发布图片标识 |
| created_at | 草稿图片关联时间，UTC |

## user_block

用户自行建立的双向内容屏蔽关系

| 字段 | 说明 |
| --- | --- |
| id | 屏蔽关系主键 |
| user_id | 主动屏蔽的用户 |
| blocked_user_id | 被屏蔽的用户，双方内容互不可见 |
| created_at | 屏蔽建立时间，UTC |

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

## post_publication

作者主动公开的版本授权

| 字段 | 说明 |
| --- | --- |
| post_id | 作者主动确认公开的主记录主键 |
| token | 随机公开令牌，撤回后重新分享必须更换 |
| revision | 作者预览并确认的主记录版本 |
| include_time | 是否公开发生日期和模糊时间描述 |
| include_location | 是否公开作者填写的地点 |
| include_link | 是否公开作者填写的外部链接 |
| published_at | 明确确认分享的时间，UTC |

## upload_day_usage

每日上传累计用量，不随图片或记录删除而重置

| 字段 | 说明 |
| --- | --- |
| user_id | 上传账号，删除图片不重置当天次数 |
| usage_on | 配额日期，按 UTC 自然日划分 |
| image_count | 当天成功上传的图片张数 |
| byte_count | 当天成功上传并重编码后的总字节数 |

