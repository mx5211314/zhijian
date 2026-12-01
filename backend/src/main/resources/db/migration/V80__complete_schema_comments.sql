-- 按 H2 V79 的实际缺失项补齐中文注释；与 MySQL 使用同一数据字典。

COMMENT ON COLUMN account_email_challenge.id IS '随机挑战标识';
COMMENT ON COLUMN account_email_challenge.user_id IS '挑战所属账号';
COMMENT ON COLUMN account_email_challenge.purpose IS 'BIND绑定或RESET找回，不可混用';
COMMENT ON COLUMN account_email_challenge.email_address IS '本次目标邮箱';
COMMENT ON COLUMN account_email_challenge.code_hash IS 'BCrypt验证码散列，不保存明文';
COMMENT ON COLUMN account_email_challenge.auth_version IS '申请时的认证版本';
COMMENT ON COLUMN account_email_challenge.failures IS '错误次数，最多五次';
COMMENT ON COLUMN account_email_challenge.created_at IS '申请时间，UTC';
COMMENT ON COLUMN account_email_challenge.expires_at IS '验证码截止时间，UTC';
COMMENT ON COLUMN account_email_challenge.used_at IS '消费或作废时间，UTC';

COMMENT ON COLUMN account_login_device.id IS '展示给本人用于管理的随机设备标识，不是会话凭证';
COMMENT ON COLUMN account_login_device.user_id IS '所属账号';
COMMENT ON COLUMN account_login_device.session_hash IS 'Session ID 的 SHA-256，不保存登录凭证';
COMMENT ON COLUMN account_login_device.browser_hash IS '浏览器识别令牌的 SHA-256';
COMMENT ON COLUMN account_login_device.auth_version IS '登记时的账号认证版本';
COMMENT ON COLUMN account_login_device.device_name IS '从系统和浏览器识别的辅助名称';
COMMENT ON COLUMN account_login_device.address_hint IS '脱敏网络地址，不信任客户端转发头';
COMMENT ON COLUMN account_login_device.signed_in_at IS '本次登录时间，UTC';
COMMENT ON COLUMN account_login_device.last_active_at IS '最近活动时间，UTC，最多每三十秒更新一次';
COMMENT ON COLUMN account_login_device.expires_at IS '会话到期时间，UTC';
COMMENT ON COLUMN account_login_device.revoked_at IS '退出或撤销时间，UTC';


COMMENT ON COLUMN account_security_event.id IS '安全记录游标';
COMMENT ON COLUMN account_security_event.user_id IS '所属账号';
COMMENT ON COLUMN account_security_event.kind IS '成功操作类型';
COMMENT ON COLUMN account_security_event.body IS '不含密码、验证码、恢复码或完整邮箱的说明';
COMMENT ON COLUMN account_security_event.device_name IS '操作设备名称';
COMMENT ON COLUMN account_security_event.address_hint IS '脱敏网络地址';
COMMENT ON COLUMN account_security_event.alert IS '是否作为安全提醒';
COMMENT ON COLUMN account_security_event.created_at IS '操作时间，UTC';
COMMENT ON COLUMN account_security_event.read_at IS '已读时间，UTC';

COMMENT ON COLUMN activity_rsvp.id IS '活动报名主键';
COMMENT ON COLUMN activity_rsvp.activity_id IS '关联圈内活动主键';
COMMENT ON COLUMN activity_rsvp.member_id IS '关联当前圈子成员关系主键';
COMMENT ON COLUMN activity_rsvp.response IS '活动报名响应：GOING 参加、TENTATIVE 待定、DECLINED 不参加';
COMMENT ON COLUMN activity_rsvp.created_at IS '创建时间，UTC';
COMMENT ON COLUMN activity_rsvp.updated_at IS '最近更新时间，UTC';

COMMENT ON COLUMN admin_audit.id IS '管理审计主键';
COMMENT ON COLUMN admin_audit.actor_id IS '执行操作的用户主键';
COMMENT ON COLUMN admin_audit.announcement_id IS '关联站点公告主键';
COMMENT ON COLUMN admin_audit.action IS '管理员执行的公告或运维操作类型';
COMMENT ON COLUMN admin_audit.created_at IS '创建时间，UTC';
COMMENT ON COLUMN admin_audit.operations_target IS '关联运维操作目标标识';

COMMENT ON COLUMN announcement_read.id IS '公告已读关系主键';
COMMENT ON COLUMN announcement_read.announcement_id IS '关联站点公告主键';
COMMENT ON COLUMN announcement_read.user_id IS '关联用户主键';
COMMENT ON COLUMN announcement_read.read_revision IS '已读公告的内容修订号';
COMMENT ON COLUMN announcement_read.read_at IS '本人阅读时间，UTC';


COMMENT ON TABLE author_follow IS '用户对公开作者的关注关系';
COMMENT ON COLUMN author_follow.id IS '作者关注关系主键';
COMMENT ON COLUMN author_follow.user_id IS '发起关注的用户主键';
COMMENT ON COLUMN author_follow.author_id IS '被关注作者用户主键';
COMMENT ON COLUMN author_follow.created_at IS '创建时间，UTC';

COMMENT ON COLUMN bookmark.folder_id IS '所属个人收藏夹，空为默认收藏';

COMMENT ON TABLE bookmark_folder IS '个人收藏夹，不授予额外内容权限';
COMMENT ON COLUMN bookmark_folder.id IS '个人收藏夹主键';
COMMENT ON COLUMN bookmark_folder.user_id IS '收藏夹所有者';
COMMENT ON COLUMN bookmark_folder.name IS '收藏夹名称';
COMMENT ON COLUMN bookmark_folder.created_at IS '创建时间，UTC';

COMMENT ON TABLE capsule_entry IS '时间胶囊内已封存的文字内容';
COMMENT ON COLUMN capsule_entry.id IS '胶囊封存内容主键';
COMMENT ON COLUMN capsule_entry.capsule_id IS '所属时间胶囊主键';
COMMENT ON COLUMN capsule_entry.author_id IS '内容作者用户主键';
COMMENT ON COLUMN capsule_entry.body IS '胶囊中已封存的文字，开启前按封存权限读取';
COMMENT ON COLUMN capsule_entry.sealed_at IS '内容封存时间，UTC';
COMMENT ON COLUMN capsule_entry.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN capsule_entry.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';

COMMENT ON TABLE capsule_notice IS '时间胶囊邀请与到期的站内提醒';
COMMENT ON COLUMN capsule_notice.id IS '胶囊通知主键';
COMMENT ON COLUMN capsule_notice.capsule_id IS '所属时间胶囊主键';
COMMENT ON COLUMN capsule_notice.user_id IS '胶囊通知接收者用户主键';
COMMENT ON COLUMN capsule_notice.kind IS '胶囊通知类型：INVITED 获邀、OPENED 已开启';
COMMENT ON COLUMN capsule_notice.created_at IS '创建时间，UTC';
COMMENT ON COLUMN capsule_notice.read_at IS '本人阅读时间，UTC；为空表示未读';

COMMENT ON TABLE capsule_participant IS '时间胶囊参与者与封存权限';
COMMENT ON COLUMN capsule_participant.capsule_id IS '所属时间胶囊主键';
COMMENT ON COLUMN capsule_participant.user_id IS '关联用户主键';
COMMENT ON COLUMN capsule_participant.member_id IS '关联当前圈子成员关系主键';
COMMENT ON COLUMN capsule_participant.can_write IS '是否允许向胶囊封存内容';

COMMENT ON TABLE checklist_item IS '圈子共享清单的事项、认领与完成记录';
COMMENT ON COLUMN checklist_item.id IS '清单事项主键';
COMMENT ON COLUMN checklist_item.list_id IS '所属共享清单主键';
COMMENT ON COLUMN checklist_item.creator_id IS '创建者用户主键';
COMMENT ON COLUMN checklist_item.title IS '标题，按纯文本处理';
COMMENT ON COLUMN checklist_item.note IS '补充说明，按纯文本处理';
COMMENT ON COLUMN checklist_item.due_on IS '约定归还日期，按北京时间日历';
COMMENT ON COLUMN checklist_item.assignee_member_id IS '事项认领者的当前圈子成员关系主键，未认领为空';
COMMENT ON COLUMN checklist_item.status IS '事项状态：OPEN 待完成、DONE 已完成';
COMMENT ON COLUMN checklist_item.completed_at IS '完成时间，UTC';
COMMENT ON COLUMN checklist_item.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN checklist_item.deleted IS '是否已逻辑删除';
COMMENT ON COLUMN checklist_item.memory_post_id IS '事项转换生成的共同回忆主键';
COMMENT ON COLUMN checklist_item.memory_hash IS '事项转为共同回忆时的内容指纹，防止冲突重试';
COMMENT ON COLUMN checklist_item.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN checklist_item.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN checklist_item.created_at IS '创建时间，UTC';
COMMENT ON COLUMN checklist_item.updated_at IS '最近更新时间，UTC';


COMMENT ON COLUMN circle_activity.id IS '圈内活动主键';
COMMENT ON COLUMN circle_activity.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_activity.creator_id IS '创建者用户主键';
COMMENT ON COLUMN circle_activity.title IS '标题，按纯文本处理';
COMMENT ON COLUMN circle_activity.description IS '说明，按纯文本处理';
COMMENT ON COLUMN circle_activity.location IS '自愿填写的地点描述';
COMMENT ON COLUMN circle_activity.status IS '活动状态：PLANNED 计划中、COMPLETED 已完成、CANCELLED 已取消';
COMMENT ON COLUMN circle_activity.cancel_reason IS '活动取消原因';
COMMENT ON COLUMN circle_activity.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN circle_activity.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN circle_activity.created_at IS '创建时间，UTC';
COMMENT ON COLUMN circle_activity.updated_at IS '最近更新时间，UTC';
COMMENT ON COLUMN circle_activity.registration_deadline IS '报名截止时间，UTC；为空时按活动规则处理';

COMMENT ON TABLE circle_anniversary IS '圈子纪念日与周年回顾';
COMMENT ON COLUMN circle_anniversary.id IS '圈子纪念日主键';
COMMENT ON COLUMN circle_anniversary.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_anniversary.creator_id IS '创建者用户主键';
COMMENT ON COLUMN circle_anniversary.title IS '标题，按纯文本处理';
COMMENT ON COLUMN circle_anniversary.description IS '说明，按纯文本处理';
COMMENT ON COLUMN circle_anniversary.occurred_on IS '事情实际发生日期';
COMMENT ON COLUMN circle_anniversary.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN circle_anniversary.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN circle_anniversary.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN circle_anniversary.created_at IS '创建时间，UTC';
COMMENT ON COLUMN circle_anniversary.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE circle_checklist IS '圈内共享事项清单';
COMMENT ON COLUMN circle_checklist.id IS '共享清单主键';
COMMENT ON COLUMN circle_checklist.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_checklist.creator_id IS '创建者用户主键';
COMMENT ON COLUMN circle_checklist.title IS '标题，按纯文本处理';
COMMENT ON COLUMN circle_checklist.description IS '说明，按纯文本处理';
COMMENT ON COLUMN circle_checklist.category IS '清单分类：WISH 心愿、PREPARATION 筹备';
COMMENT ON COLUMN circle_checklist.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN circle_checklist.deleted IS '是否已逻辑删除';
COMMENT ON COLUMN circle_checklist.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN circle_checklist.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN circle_checklist.created_at IS '创建时间，UTC';
COMMENT ON COLUMN circle_checklist.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE circle_file IS '圈子文件库的文件条目与当前版本';
COMMENT ON COLUMN circle_file.id IS '圈子文件主键';
COMMENT ON COLUMN circle_file.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_file.creator_id IS '创建者用户主键';
COMMENT ON COLUMN circle_file.title IS '标题，按纯文本处理';
COMMENT ON COLUMN circle_file.category IS '文件分类：ITINERARY 行程、GUIDE 攻略、RECEIPT 票据、REFERENCE 资料';
COMMENT ON COLUMN circle_file.description IS '说明，按纯文本处理';
COMMENT ON COLUMN circle_file.post_id IS '关联主记录主键';
COMMENT ON COLUMN circle_file.activity_id IS '关联圈内活动主键';
COMMENT ON COLUMN circle_file.current_version IS '当前文件版本号';
COMMENT ON COLUMN circle_file.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN circle_file.deleted IS '是否已逻辑删除';
COMMENT ON COLUMN circle_file.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN circle_file.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN circle_file.created_at IS '创建时间，UTC';
COMMENT ON COLUMN circle_file.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE circle_file_version IS '圈子文件的不可覆盖历史版本与私有存储信息';
COMMENT ON COLUMN circle_file_version.id IS '文件版本主键';
COMMENT ON COLUMN circle_file_version.file_id IS '所属圈子文件主键';
COMMENT ON COLUMN circle_file_version.version_number IS '不可覆盖的文件版本序号';
COMMENT ON COLUMN circle_file_version.uploader_id IS '上传者用户主键';
COMMENT ON COLUMN circle_file_version.original_filename IS '清理后的原始文件名，仅用于展示和下载';
COMMENT ON COLUMN circle_file_version.storage_key IS '私有文件存储标识，不直接暴露真实路径';
COMMENT ON COLUMN circle_file_version.content_type IS '文件 MIME 类型';
COMMENT ON COLUMN circle_file_version.file_size IS '文件大小，字节';
COMMENT ON COLUMN circle_file_version.sha256 IS '文件内容的 SHA-256 摘要';
COMMENT ON COLUMN circle_file_version.note IS '补充说明，按纯文本处理';
COMMENT ON COLUMN circle_file_version.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN circle_file_version.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN circle_file_version.created_at IS '创建时间，UTC';

COMMENT ON TABLE circle_footprint IS '圈子共同足迹与自愿填写的位置故事';
COMMENT ON COLUMN circle_footprint.id IS '圈子足迹主键';
COMMENT ON COLUMN circle_footprint.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_footprint.creator_id IS '创建者用户主键';
COMMENT ON COLUMN circle_footprint.title IS '标题，按纯文本处理';
COMMENT ON COLUMN circle_footprint.story IS '故事正文，按纯文本处理';
COMMENT ON COLUMN circle_footprint.label IS '自愿填写的地点标签';
COMMENT ON COLUMN circle_footprint.precision_level IS '地点精度：CITY 城市、AREA 区域、PLACE 地点';
COMMENT ON COLUMN circle_footprint.latitude IS '纬度，按精度设置保存';
COMMENT ON COLUMN circle_footprint.longitude IS '经度，按精度设置保存';
COMMENT ON COLUMN circle_footprint.occurred_on IS '事情实际发生日期';
COMMENT ON COLUMN circle_footprint.post_id IS '关联主记录主键';
COMMENT ON COLUMN circle_footprint.activity_id IS '关联圈内活动主键';
COMMENT ON COLUMN circle_footprint.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN circle_footprint.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN circle_footprint.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN circle_footprint.created_at IS '创建时间，UTC';
COMMENT ON COLUMN circle_footprint.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE circle_footprint_route IS '圈子共同足迹路线';
COMMENT ON COLUMN circle_footprint_route.id IS '足迹路线主键';
COMMENT ON COLUMN circle_footprint_route.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_footprint_route.creator_id IS '创建者用户主键';
COMMENT ON COLUMN circle_footprint_route.title IS '标题，按纯文本处理';
COMMENT ON COLUMN circle_footprint_route.description IS '说明，按纯文本处理';
COMMENT ON COLUMN circle_footprint_route.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN circle_footprint_route.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN circle_footprint_route.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN circle_footprint_route.created_at IS '创建时间，UTC';
COMMENT ON COLUMN circle_footprint_route.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE circle_footprint_route_stop IS '足迹路线中的有序地点';
COMMENT ON COLUMN circle_footprint_route_stop.id IS '路线站点主键';
COMMENT ON COLUMN circle_footprint_route_stop.route_id IS '所属足迹路线主键';
COMMENT ON COLUMN circle_footprint_route_stop.footprint_id IS '关联足迹主键';
COMMENT ON COLUMN circle_footprint_route_stop.position IS '排列位置';

COMMENT ON TABLE circle_introduction IS '圈子成员自愿发布的自我介绍';
COMMENT ON COLUMN circle_introduction.id IS '圈友介绍主键';
COMMENT ON COLUMN circle_introduction.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_introduction.member_id IS '关联当前圈子成员关系主键';
COMMENT ON COLUMN circle_introduction.name IS '本人希望在该圈展示的称呼';
COMMENT ON COLUMN circle_introduction.relationship IS '本人填写的圈内关系说明';
COMMENT ON COLUMN circle_introduction.about IS '自愿填写的个人介绍';
COMMENT ON COLUMN circle_introduction.interests IS '用户自愿填写的兴趣';
COMMENT ON COLUMN circle_introduction.published IS '是否由本人主动发布';
COMMENT ON COLUMN circle_introduction.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN circle_introduction.updated_at IS '最近更新时间，UTC';


COMMENT ON TABLE circle_join_request IS '单次邀请的入圈申请，批准之前不产生圈子成员身份';
COMMENT ON COLUMN circle_join_request.id IS '入圈申请主键';
COMMENT ON COLUMN circle_join_request.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_join_request.invite_id IS '申请所使用的邀请主键';
COMMENT ON COLUMN circle_join_request.applicant_id IS '申请入圈的用户主键';
COMMENT ON COLUMN circle_join_request.message IS '申请留言，纯文本';
COMMENT ON COLUMN circle_join_request.status IS '申请状态：PENDING 待审、APPROVED 已批准、REJECTED 已拒绝、WITHDRAWN 已撤回、CANCELLED 已取消、EXPIRED 已过期';
COMMENT ON COLUMN circle_join_request.reviewer_id IS '审核者用户主键';
COMMENT ON COLUMN circle_join_request.review_note IS '审核处理说明';
COMMENT ON COLUMN circle_join_request.created_at IS '创建时间，UTC';
COMMENT ON COLUMN circle_join_request.resolved_at IS '申请处理时间，UTC';
COMMENT ON COLUMN circle_join_request.result_read_at IS '申请人阅读处理结果的时间，UTC';

COMMENT ON COLUMN circle_member.sort_order IS '成员个人圈子顺序';
COMMENT ON COLUMN circle_member.pinned IS '成员个人置顶';
COMMENT ON COLUMN circle_member.inactivity_snoozed_until IS '个人长期未更新提示暂缓至 UTC';

COMMENT ON TABLE circle_member_action IS '圈子成员角色、移除、退出和圈主转让的操作审计';
COMMENT ON COLUMN circle_member_action.id IS '成员操作审计主键';
COMMENT ON COLUMN circle_member_action.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_member_action.actor_id IS '执行操作的用户主键';
COMMENT ON COLUMN circle_member_action.member_id IS '被操作成员的用户主键，关联 app_user.id';
COMMENT ON COLUMN circle_member_action.action IS '成员操作：ROLE_CHANGED 角色调整、MEMBER_REMOVED 移除、MEMBER_LEFT 退出、OWNER_TRANSFERRED 转让圈主';
COMMENT ON COLUMN circle_member_action.reason IS '原因说明';
COMMENT ON COLUMN circle_member_action.created_at IS '创建时间，UTC';

COMMENT ON TABLE circle_notification_mute IS '按当前成员关系保存的圈子免打扰设置';
COMMENT ON COLUMN circle_notification_mute.id IS '圈子免打扰配置主键';
COMMENT ON COLUMN circle_notification_mute.member_id IS '关联当前圈子成员关系主键';
COMMENT ON COLUMN circle_notification_mute.user_id IS '关联用户主键';
COMMENT ON COLUMN circle_notification_mute.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_notification_mute.muted_until IS '圈子免打扰截止时间，UTC；为空表示持续免打扰';

COMMENT ON TABLE circle_poll IS '圈内投票主题与参与规则';
COMMENT ON COLUMN circle_poll.id IS '圈内投票主键';
COMMENT ON COLUMN circle_poll.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_poll.creator_id IS '创建者用户主键';
COMMENT ON COLUMN circle_poll.question IS '投票问题，纯文本';
COMMENT ON COLUMN circle_poll.multiple IS '是否允许多选';
COMMENT ON COLUMN circle_poll.closes_at IS '投票截止时间，UTC';
COMMENT ON COLUMN circle_poll.allow_change IS '是否允许在截止前修改投票';
COMMENT ON COLUMN circle_poll.results_visibility IS '投票结果可见规则：ALWAYS 始终、AFTER_VOTE 投票后、AFTER_CLOSE 截止后';
COMMENT ON COLUMN circle_poll.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN circle_poll.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN circle_poll.created_at IS '创建时间，UTC';

COMMENT ON TABLE circle_welcome IS '圈子欢迎页与相处约定';
COMMENT ON COLUMN circle_welcome.circle_id IS '欢迎页所属圈子主键，每圈一份';
COMMENT ON COLUMN circle_welcome.title IS '标题，按纯文本处理';
COMMENT ON COLUMN circle_welcome.introduction IS '圈子欢迎介绍，纯文本';
COMMENT ON COLUMN circle_welcome.relationships IS '圈子关系背景说明，纯文本';
COMMENT ON COLUMN circle_welcome.conventions IS '圈子成员约定，纯文本';
COMMENT ON COLUMN circle_welcome.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN circle_welcome.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE circle_welcome_feature IS '圈子欢迎页精选回忆及展示顺序';
COMMENT ON COLUMN circle_welcome_feature.id IS '欢迎页精选记录主键';
COMMENT ON COLUMN circle_welcome_feature.circle_id IS '所属圈子主键';
COMMENT ON COLUMN circle_welcome_feature.post_id IS '关联主记录主键';
COMMENT ON COLUMN circle_welcome_feature.note IS '补充说明，按纯文本处理';
COMMENT ON COLUMN circle_welcome_feature.position_index IS '展示顺序';

COMMENT ON COLUMN comment_entry.reply_to_comment_id IS '直接回复的评论主键';
COMMENT ON COLUMN comment_entry.thread_root_id IS '讨论串最初评论主键';

COMMENT ON TABLE content_mention IS '记录、评论和共同补充中的用户提及关系';
COMMENT ON COLUMN content_mention.id IS '用户提及关系主键';
COMMENT ON COLUMN content_mention.post_id IS '关联主记录主键';
COMMENT ON COLUMN content_mention.target_type IS '提及来源类型：POST 主记录、COMMENT 评论、CONTRIBUTION 共同补充';
COMMENT ON COLUMN content_mention.activity_id IS '提及来源主键，由 target_type 区分记录、评论或共同补充；不是聚会活动主键';
COMMENT ON COLUMN content_mention.user_id IS '关联用户主键';


COMMENT ON COLUMN content_write_operation.id IS '幂等写入回执主键';
COMMENT ON COLUMN content_write_operation.author_id IS '内容作者用户主键';
COMMENT ON COLUMN content_write_operation.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN content_write_operation.operation IS '幂等写入操作类型';
COMMENT ON COLUMN content_write_operation.fingerprint IS '请求内容指纹，用于识别相同操作与冲突重试';
COMMENT ON COLUMN content_write_operation.result_id IS '幂等写入返回的结果主键';
COMMENT ON COLUMN content_write_operation.created_at IS '创建时间，UTC';

COMMENT ON COLUMN contribution.deleted IS '共同补充回收站软删除标记';

COMMENT ON TABLE direct_conversation IS '两位用户之间的私信会话与消息请求状态';
COMMENT ON COLUMN direct_conversation.id IS '私信会话主键';
COMMENT ON COLUMN direct_conversation.lower_user_id IS '会话双方中较小的用户主键，用于规范唯一用户对';
COMMENT ON COLUMN direct_conversation.upper_user_id IS '会话双方中较大的用户主键，用于规范唯一用户对';
COMMENT ON COLUMN direct_conversation.requester_id IS '发起私信消息请求的用户主键';
COMMENT ON COLUMN direct_conversation.status IS '私信状态：PENDING 待接受、ACCEPTED 已接受、DECLINED 已谢绝、REFUSED 已拒绝';
COMMENT ON COLUMN direct_conversation.lower_read_id IS '较小用户主键一方已读到的消息主键，初始为零';
COMMENT ON COLUMN direct_conversation.upper_read_id IS '较大用户主键一方已读到的消息主键，初始为零';
COMMENT ON COLUMN direct_conversation.created_at IS '创建时间，UTC';
COMMENT ON COLUMN direct_conversation.updated_at IS '最近更新时间，UTC';

COMMENT ON COLUMN direct_message.id IS '私信消息主键';
COMMENT ON COLUMN direct_message.conversation_id IS '所属私信会话主键';
COMMENT ON COLUMN direct_message.sender_id IS '私信发送者用户主键';
COMMENT ON COLUMN direct_message.body IS '正文，按纯文本处理';
COMMENT ON COLUMN direct_message.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN direct_message.removed IS '是否已移除该消息内容';
COMMENT ON COLUMN direct_message.created_at IS '创建时间，UTC';

COMMENT ON TABLE direct_message_report IS '私信举报、内容快照与审核记录';
COMMENT ON COLUMN direct_message_report.id IS '私信举报主键';
COMMENT ON COLUMN direct_message_report.reporter_id IS '举报者用户主键';
COMMENT ON COLUMN direct_message_report.message_id IS '被举报私信消息主键';
COMMENT ON COLUMN direct_message_report.target_user_id IS '被举报用户主键';
COMMENT ON COLUMN direct_message_report.body_snapshot IS '举报时保存的消息正文快照';
COMMENT ON COLUMN direct_message_report.reason IS '举报类别：SPAM 垃圾信息、HARASSMENT 骚扰、PRIVACY 隐私、OTHER 其他';
COMMENT ON COLUMN direct_message_report.details IS '举报补充说明';
COMMENT ON COLUMN direct_message_report.status IS '举报状态：PENDING 待审核、ACTIONED 已处置、DISMISSED 已驳回';
COMMENT ON COLUMN direct_message_report.created_at IS '创建时间，UTC';
COMMENT ON COLUMN direct_message_report.reviewer_id IS '审核者用户主键';
COMMENT ON COLUMN direct_message_report.reviewed_at IS '审核时间，UTC';
COMMENT ON COLUMN direct_message_report.review_note IS '审核处理说明';

COMMENT ON COLUMN discovery_entry.id IS '发现页索引主键';
COMMENT ON COLUMN discovery_entry.post_id IS '关联主记录主键';
COMMENT ON COLUMN discovery_entry.tags IS '用户自愿填写的标签';
COMMENT ON COLUMN discovery_entry.created_at IS '创建时间，UTC';

COMMENT ON TABLE draft_collaboration IS '显式邀请圈友共同编辑的草稿会话';
COMMENT ON COLUMN draft_collaboration.id IS '多人协作会话主键';
COMMENT ON COLUMN draft_collaboration.draft_id IS '作者私有云端草稿';
COMMENT ON COLUMN draft_collaboration.author_id IS '最终审阅和发布者';
COMMENT ON COLUMN draft_collaboration.circle_id IS '协作期间的目标私密圈子';
COMMENT ON COLUMN draft_collaboration.created_at IS '创建时间，UTC';

COMMENT ON TABLE draft_collaboration_section IS '旅行、聚会或共同故事的独立认领分段';
COMMENT ON COLUMN draft_collaboration_section.id IS '协作分段主键';
COMMENT ON COLUMN draft_collaboration_section.collaboration_id IS '协作会话';
COMMENT ON COLUMN draft_collaboration_section.title IS '分段标题';
COMMENT ON COLUMN draft_collaboration_section.body IS '分段正文';
COMMENT ON COLUMN draft_collaboration_section.claimant_id IS '认领者；空表示未认领';
COMMENT ON COLUMN draft_collaboration_section.status IS 'OPEN 未认领、CLAIMED 已认领、COMPLETED 已完成';
COMMENT ON COLUMN draft_collaboration_section.revision IS '分段乐观锁修订号';
COMMENT ON COLUMN draft_collaboration_section.created_at IS '创建时间，UTC';
COMMENT ON COLUMN draft_collaboration_section.updated_at IS '更新时间，UTC';

COMMENT ON TABLE draft_collaboration_suggestion IS '建议独立留存，仅草稿作者可以裁决';
COMMENT ON COLUMN draft_collaboration_suggestion.id IS '修改建议主键';
COMMENT ON COLUMN draft_collaboration_suggestion.collaboration_id IS '协作会话';
COMMENT ON COLUMN draft_collaboration_suggestion.section_id IS '建议所属分段';
COMMENT ON COLUMN draft_collaboration_suggestion.author_id IS '建议提交人';
COMMENT ON COLUMN draft_collaboration_suggestion.proposed_body IS '完整替换正文';
COMMENT ON COLUMN draft_collaboration_suggestion.note IS '建议说明';
COMMENT ON COLUMN draft_collaboration_suggestion.base_section_revision IS '提交建议时分段修订号，避免采纳过期内容';
COMMENT ON COLUMN draft_collaboration_suggestion.status IS 'PENDING 待审、ACCEPTED 已采纳、REJECTED 已驳回';
COMMENT ON COLUMN draft_collaboration_suggestion.revision IS '建议裁决修订号';
COMMENT ON COLUMN draft_collaboration_suggestion.decided_at IS '作者裁决时间，UTC';
COMMENT ON COLUMN draft_collaboration_suggestion.created_at IS '提交时间，UTC';

COMMENT ON TABLE draft_collaborator IS '协作者白名单；读取还需验证仍为当前圈成员';
COMMENT ON COLUMN draft_collaborator.id IS '受邀协作者关系主键';
COMMENT ON COLUMN draft_collaborator.collaboration_id IS '协作会话';
COMMENT ON COLUMN draft_collaborator.user_id IS '明确受邀的用户';
COMMENT ON COLUMN draft_collaborator.invited_at IS '邀请时间，UTC';


COMMENT ON TABLE gathering_ledger IS '圈内聚会与出游的费用账本';
COMMENT ON COLUMN gathering_ledger.id IS '聚会账本主键';
COMMENT ON COLUMN gathering_ledger.circle_id IS '所属圈子主键';
COMMENT ON COLUMN gathering_ledger.creator_id IS '创建者用户主键';
COMMENT ON COLUMN gathering_ledger.title IS '标题，按纯文本处理';
COMMENT ON COLUMN gathering_ledger.description IS '说明，按纯文本处理';
COMMENT ON COLUMN gathering_ledger.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN gathering_ledger.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN gathering_ledger.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN gathering_ledger.created_at IS '创建时间，UTC';
COMMENT ON COLUMN gathering_ledger.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE homepage_preference IS '用户个人首页的圈子、类型和密度偏好';
COMMENT ON COLUMN homepage_preference.user_id IS '首页偏好所属用户主键';
COMMENT ON COLUMN homepage_preference.favorite_circle_ids IS '首页常用圈子标识列表，JSON';
COMMENT ON COLUMN homepage_preference.circle_id IS '本人首页当前圈子筛选，未指定为空';
COMMENT ON COLUMN homepage_preference.kind IS '首页类型筛选：ALL 全部、NOTE 日常、MEMORY 回忆、PHOTOS 照片';
COMMENT ON COLUMN homepage_preference.density IS '首页展示密度：COMPACT 紧凑、LARGE 大图';
COMMENT ON COLUMN homepage_preference.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE homepage_recent_visit IS '用户本人最近浏览的记录';
COMMENT ON COLUMN homepage_recent_visit.user_id IS '关联用户主键';
COMMENT ON COLUMN homepage_recent_visit.post_id IS '关联主记录主键';
COMMENT ON COLUMN homepage_recent_visit.viewed_at IS '最近浏览时间，UTC';

COMMENT ON TABLE join_request_read IS '圈子管理成员对入圈申请的已读记录';
COMMENT ON COLUMN join_request_read.member_id IS '关联当前圈子成员关系主键';
COMMENT ON COLUMN join_request_read.request_id IS '已读的入圈申请主键，关联 circle_join_request.id';
COMMENT ON COLUMN join_request_read.read_at IS '本人阅读时间，UTC';

COMMENT ON TABLE ledger_expense IS '聚会账本支出与作废留痕';
COMMENT ON COLUMN ledger_expense.id IS '账本支出主键';
COMMENT ON COLUMN ledger_expense.ledger_id IS '所属聚会账本主键';
COMMENT ON COLUMN ledger_expense.purpose IS '支出用途';
COMMENT ON COLUMN ledger_expense.amount_cents IS '金额，单位为人民币分，避免浮点误差';
COMMENT ON COLUMN ledger_expense.payer_id IS '实际垫付费用的用户主键';
COMMENT ON COLUMN ledger_expense.recorded_by IS '记录支出的用户主键';
COMMENT ON COLUMN ledger_expense.occurred_on IS '事情实际发生日期';
COMMENT ON COLUMN ledger_expense.split_mode IS '费用分摊方式：EQUAL 均分、CUSTOM 自定义金额';
COMMENT ON COLUMN ledger_expense.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN ledger_expense.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN ledger_expense.created_at IS '创建时间，UTC';
COMMENT ON COLUMN ledger_expense.updated_at IS '最近更新时间，UTC';
COMMENT ON COLUMN ledger_expense.voided_by IS '作废支出的用户主键';
COMMENT ON COLUMN ledger_expense.voided_at IS '支出作废时间，UTC';
COMMENT ON COLUMN ledger_expense.void_reason IS '作废支出的原因';

COMMENT ON TABLE ledger_expense_share IS '账本每笔支出的个人分摊金额';
COMMENT ON COLUMN ledger_expense_share.id IS '费用分摊主键';
COMMENT ON COLUMN ledger_expense_share.ledger_id IS '所属聚会账本主键';
COMMENT ON COLUMN ledger_expense_share.expense_id IS '所属账本支出主键';
COMMENT ON COLUMN ledger_expense_share.user_id IS '关联用户主键';
COMMENT ON COLUMN ledger_expense_share.amount_cents IS '金额，单位为人民币分，避免浮点误差';

COMMENT ON TABLE ledger_participant IS '聚会账本的参与者及显示名称';
COMMENT ON COLUMN ledger_participant.id IS '账本参与者主键';
COMMENT ON COLUMN ledger_participant.ledger_id IS '所属聚会账本主键';
COMMENT ON COLUMN ledger_participant.user_id IS '关联用户主键';
COMMENT ON COLUMN ledger_participant.display_name IS '账本中保存的参与者显示名称';

COMMENT ON TABLE ledger_settlement IS '聚会账本已确认还款与撤销记录';
COMMENT ON COLUMN ledger_settlement.id IS '还款确认主键';
COMMENT ON COLUMN ledger_settlement.ledger_id IS '所属聚会账本主键';
COMMENT ON COLUMN ledger_settlement.from_user_id IS '还款付款方用户主键';
COMMENT ON COLUMN ledger_settlement.to_user_id IS '还款收款方用户主键';
COMMENT ON COLUMN ledger_settlement.amount_cents IS '金额，单位为人民币分，避免浮点误差';
COMMENT ON COLUMN ledger_settlement.note IS '补充说明，按纯文本处理';
COMMENT ON COLUMN ledger_settlement.confirmed_by IS '确认还款的用户主键';
COMMENT ON COLUMN ledger_settlement.confirmed_at IS '还款确认时间，UTC';
COMMENT ON COLUMN ledger_settlement.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN ledger_settlement.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN ledger_settlement.reversed_by IS '撤销还款确认的用户主键';
COMMENT ON COLUMN ledger_settlement.reversed_at IS '撤销还款确认的时间，UTC';
COMMENT ON COLUMN ledger_settlement.reverse_reason IS '撤销还款确认的原因';

COMMENT ON COLUMN media_asset.caption IS '照片说明';
COMMENT ON COLUMN media_asset.sort_index IS '主记录或补充内的照片顺序';
COMMENT ON COLUMN media_asset.capsule_entry_id IS '关联时间胶囊封存内容主键';

COMMENT ON TABLE memory_book IS '个人或圈子的回忆册及编辑状态';
COMMENT ON COLUMN memory_book.id IS '回忆册主键';
COMMENT ON COLUMN memory_book.owner_id IS '所有者用户主键';
COMMENT ON COLUMN memory_book.circle_id IS '所属圈子主键';
COMMENT ON COLUMN memory_book.kind IS '回忆册类型：MONTHLY 月度、YEARLY 年度、TOPIC 主题';
COMMENT ON COLUMN memory_book.title IS '标题，按纯文本处理';
COMMENT ON COLUMN memory_book.description IS '说明，按纯文本处理';
COMMENT ON COLUMN memory_book.from_date IS '回忆册收录起始日期';
COMMENT ON COLUMN memory_book.to_date IS '回忆册收录结束日期';
COMMENT ON COLUMN memory_book.cover_media_id IS '回忆册封面图片标识';
COMMENT ON COLUMN memory_book.status IS '回忆册状态：DRAFT 草稿、SAVED 已保存、SHARED 已分享';
COMMENT ON COLUMN memory_book.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN memory_book.created_at IS '创建时间，UTC';
COMMENT ON COLUMN memory_book.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE memory_book_entry IS '回忆册选入记录的文字快照与章节顺序';
COMMENT ON COLUMN memory_book_entry.id IS '回忆册条目主键';
COMMENT ON COLUMN memory_book_entry.book_id IS '所属回忆册主键';
COMMENT ON COLUMN memory_book_entry.post_id IS '关联主记录主键';
COMMENT ON COLUMN memory_book_entry.source_revision IS '获选或授权时来源内容的修订号';
COMMENT ON COLUMN memory_book_entry.title IS '标题，按纯文本处理';
COMMENT ON COLUMN memory_book_entry.body IS '正文，按纯文本处理';
COMMENT ON COLUMN memory_book_entry.chapter IS '回忆册章节名称';
COMMENT ON COLUMN memory_book_entry.media_ids IS '收录图片标识列表，JSON';
COMMENT ON COLUMN memory_book_entry.sort_order IS '展示顺序';

COMMENT ON TABLE memory_book_invitation IS '回忆册明确邀请的投稿者';
COMMENT ON COLUMN memory_book_invitation.book_id IS '所属回忆册主键';
COMMENT ON COLUMN memory_book_invitation.user_id IS '关联用户主键';
COMMENT ON COLUMN memory_book_invitation.created_at IS '创建时间，UTC';

COMMENT ON TABLE memory_book_submission IS '回忆册投稿及所有者的审阅结果';
COMMENT ON COLUMN memory_book_submission.id IS '回忆册投稿主键';
COMMENT ON COLUMN memory_book_submission.book_id IS '所属回忆册主键';
COMMENT ON COLUMN memory_book_submission.post_id IS '关联主记录主键';
COMMENT ON COLUMN memory_book_submission.author_id IS '内容作者用户主键';
COMMENT ON COLUMN memory_book_submission.source_revision IS '获选或授权时来源内容的修订号';
COMMENT ON COLUMN memory_book_submission.status IS '投稿状态：PENDING 待审、ACCEPTED 已采纳、REJECTED 已驳回、WITHDRAWN 已撤回';
COMMENT ON COLUMN memory_book_submission.entry_id IS '采纳投稿后生成的回忆册条目主键';
COMMENT ON COLUMN memory_book_submission.created_at IS '创建时间，UTC';

COMMENT ON COLUMN memory_call.id IS '回忆征集主键';
COMMENT ON COLUMN memory_call.circle_id IS '所属圈子主键';
COMMENT ON COLUMN memory_call.organizer_id IS '征集发起者用户主键';
COMMENT ON COLUMN memory_call.title IS '标题，按纯文本处理';
COMMENT ON COLUMN memory_call.prompt IS '内容提示，按纯文本展示';
COMMENT ON COLUMN memory_call.reveal_mode IS '征集可见模式：IMMEDIATE 即时可见、SEALED 揭晓前封存';
COMMENT ON COLUMN memory_call.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN memory_call.created_at IS '创建时间，UTC';
COMMENT ON COLUMN memory_call.closed_at IS '征集关闭时间，UTC';
COMMENT ON COLUMN memory_call.result_post_id IS '征集整理发布后生成的共同回忆主键';

COMMENT ON COLUMN memory_call_submission.id IS '征集投稿主键';
COMMENT ON COLUMN memory_call_submission.call_id IS '所属回忆征集主键';
COMMENT ON COLUMN memory_call_submission.author_id IS '内容作者用户主键';
COMMENT ON COLUMN memory_call_submission.body IS '正文，按纯文本处理';
COMMENT ON COLUMN memory_call_submission.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN memory_call_submission.created_at IS '创建时间，UTC';
COMMENT ON COLUMN memory_call_submission.updated_at IS '最近更新时间，UTC';
COMMENT ON COLUMN memory_call_submission.contribution_id IS '关联共同补充主键';

COMMENT ON TABLE memory_game IS '圈内猜照片与故事配对的回忆小游戏';
COMMENT ON COLUMN memory_game.id IS '回忆小游戏主键';
COMMENT ON COLUMN memory_game.circle_id IS '所属圈子主键';
COMMENT ON COLUMN memory_game.creator_id IS '创建者用户主键';
COMMENT ON COLUMN memory_game.kind IS '小游戏类型：PHOTO_GUESS 猜照片、STORY_MATCH 故事配对';
COMMENT ON COLUMN memory_game.title IS '标题，按纯文本处理';
COMMENT ON COLUMN memory_game.prompt IS '内容提示，按纯文本展示';
COMMENT ON COLUMN memory_game.reveal_at IS '计划揭晓时间，UTC';
COMMENT ON COLUMN memory_game.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN memory_game.created_at IS '创建时间，UTC';
COMMENT ON COLUMN memory_game.updated_at IS '最近更新时间，UTC';
COMMENT ON COLUMN memory_game.revealed_at IS '实际揭晓时间，UTC';

COMMENT ON TABLE memory_game_item IS '回忆小游戏题目、答案与来源内容';
COMMENT ON COLUMN memory_game_item.id IS '小游戏题目主键';
COMMENT ON COLUMN memory_game_item.game_id IS '所属回忆小游戏主键';
COMMENT ON COLUMN memory_game_item.position IS '排列位置';
COMMENT ON COLUMN memory_game_item.source_post_id IS '题目引用的来源记录主键';
COMMENT ON COLUMN memory_game_item.media_id IS '关联受权限保护的图片标识';
COMMENT ON COLUMN memory_game_item.clue IS '展示给答题者的题目线索';
COMMENT ON COLUMN memory_game_item.target IS '题目待匹配的目标内容';
COMMENT ON COLUMN memory_game_item.answer IS '题目正确答案';
COMMENT ON COLUMN memory_game_item.story IS '故事正文，按纯文本处理';
COMMENT ON COLUMN memory_game_item.preview_percent IS '猜照片题目在揭晓前的预览比例';

COMMENT ON TABLE memory_game_submission IS '回忆小游戏的个人答卷与得分';
COMMENT ON COLUMN memory_game_submission.id IS '小游戏答卷主键';
COMMENT ON COLUMN memory_game_submission.game_id IS '所属回忆小游戏主键';
COMMENT ON COLUMN memory_game_submission.user_id IS '关联用户主键';
COMMENT ON COLUMN memory_game_submission.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN memory_game_submission.answers IS '用户提交的答案集合，JSON';
COMMENT ON COLUMN memory_game_submission.score IS '答卷得分';
COMMENT ON COLUMN memory_game_submission.created_at IS '创建时间，UTC';
COMMENT ON COLUMN memory_game_submission.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE memory_voice_daily_quota IS '用户每日回忆语音上传累计，不随录音删除重置';
COMMENT ON COLUMN memory_voice_daily_quota.author_id IS '内容作者用户主键';
COMMENT ON COLUMN memory_voice_daily_quota.quota_date IS '语音上传配额统计日期，按北京时间日历';
COMMENT ON COLUMN memory_voice_daily_quota.uploads IS '当日累计上传次数，不因删除内容而减少';

COMMENT ON TABLE memory_voice_memo IS '共同回忆及补充的受权限保护语音内容';
COMMENT ON COLUMN memory_voice_memo.id IS '回忆语音主键';
COMMENT ON COLUMN memory_voice_memo.post_id IS '关联主记录主键';
COMMENT ON COLUMN memory_voice_memo.contribution_id IS '关联共同补充主键';
COMMENT ON COLUMN memory_voice_memo.author_id IS '内容作者用户主键';
COMMENT ON COLUMN memory_voice_memo.target_key IS '语音目标去重标识，区分主记录与共同补充';
COMMENT ON COLUMN memory_voice_memo.content_type IS '文件 MIME 类型';
COMMENT ON COLUMN memory_voice_memo.file_size IS '文件大小，字节';
COMMENT ON COLUMN memory_voice_memo.audio_data IS '语音文件字节，由内容权限控制读取';
COMMENT ON COLUMN memory_voice_memo.created_at IS '创建时间，UTC';

COMMENT ON TABLE mood_journal IS '用户私有的每日心情与生活片段';
COMMENT ON COLUMN mood_journal.id IS '心情日记主键';
COMMENT ON COLUMN mood_journal.user_id IS '私有心情日记所属用户主键';
COMMENT ON COLUMN mood_journal.entry_date IS '心情日记日期，按北京时间日历';
COMMENT ON COLUMN mood_journal.mood IS '用户选择的心情标识';
COMMENT ON COLUMN mood_journal.reason IS '原因说明';
COMMENT ON COLUMN mood_journal.activity IS '当天记录的活动片段';
COMMENT ON COLUMN mood_journal.song IS '当天记录的歌曲';
COMMENT ON COLUMN mood_journal.book IS '当天记录的书籍';
COMMENT ON COLUMN mood_journal.story_post_id IS '关联的一篇本人记录主键';
COMMENT ON COLUMN mood_journal.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN mood_journal.created_at IS '创建时间，UTC';
COMMENT ON COLUMN mood_journal.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE mood_journal_share IS '心情日记向指定圈子的逐项分享授权';
COMMENT ON COLUMN mood_journal_share.id IS '心情分享授权主键';
COMMENT ON COLUMN mood_journal_share.journal_id IS '关联私有心情日记主键';
COMMENT ON COLUMN mood_journal_share.circle_id IS '所属圈子主键';
COMMENT ON COLUMN mood_journal_share.author_id IS '内容作者用户主键';
COMMENT ON COLUMN mood_journal_share.include_reason IS '分享时是否包含心情原因';
COMMENT ON COLUMN mood_journal_share.include_activity IS '分享时是否包含活动片段';
COMMENT ON COLUMN mood_journal_share.include_song IS '分享时是否包含歌曲';
COMMENT ON COLUMN mood_journal_share.include_book IS '分享时是否包含书籍';
COMMENT ON COLUMN mood_journal_share.created_at IS '创建时间，UTC';
COMMENT ON COLUMN mood_journal_share.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE notification_delivery IS '邮件通知已发送事件的幂等回执';
COMMENT ON COLUMN notification_delivery.id IS '邮件发送回执主键';
COMMENT ON COLUMN notification_delivery.user_id IS '关联用户主键';
COMMENT ON COLUMN notification_delivery.event_key IS '通知事件去重标识';
COMMENT ON COLUMN notification_delivery.sent_at IS '邮件成功发送时间，UTC';

COMMENT ON COLUMN notification_entry.target_type IS '通知指向的记录、评论或共同补充类型';

COMMENT ON TABLE notification_preference IS '用户通知类别、渠道、免打扰与邮件订阅偏好';
COMMENT ON COLUMN notification_preference.user_id IS '通知设置所属用户主键';
COMMENT ON COLUMN notification_preference.comment_enabled IS '是否接收评论类别通知';
COMMENT ON COLUMN notification_preference.reply_enabled IS '是否接收回复类别通知';
COMMENT ON COLUMN notification_preference.mention_enabled IS '是否接收提及类别通知';
COMMENT ON COLUMN notification_preference.contribution_enabled IS '是否接收共同补充类别通知';
COMMENT ON COLUMN notification_preference.activity_enabled IS '是否接收活动类别通知';
COMMENT ON COLUMN notification_preference.anniversary_enabled IS '是否接收纪念日类别通知';
COMMENT ON COLUMN notification_preference.in_app_enabled IS '是否开启互动站内通知';
COMMENT ON COLUMN notification_preference.email_enabled IS '是否明确开启互动邮件订阅';
COMMENT ON COLUMN notification_preference.announcement_in_app IS '是否接收站点公告的站内提醒';
COMMENT ON COLUMN notification_preference.announcement_email IS '是否明确开启公告邮件订阅';
COMMENT ON COLUMN notification_preference.quiet_enabled IS '是否启用免打扰时间段';
COMMENT ON COLUMN notification_preference.quiet_start IS '免打扰开始时刻，HH:mm';
COMMENT ON COLUMN notification_preference.quiet_end IS '免打扰结束时刻，HH:mm';
COMMENT ON COLUMN notification_preference.time_zone IS '免打扰使用的 IANA 时区名称';
COMMENT ON COLUMN notification_preference.repeat_minutes IS '同类邮件通知最小重复间隔，分钟';
COMMENT ON COLUMN notification_preference.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN notification_preference.subscribed_address IS '用户明确订阅时绑定的已验证邮箱';
COMMENT ON COLUMN notification_preference.subscribed_at IS '邮件订阅确认时间，UTC';
COMMENT ON COLUMN notification_preference.last_emailed_at IS '最近成功发送邮件的时间，UTC';
COMMENT ON COLUMN notification_preference.last_email_attempt_at IS '最近尝试发送邮件的时间，UTC';
COMMENT ON COLUMN notification_preference.subscribed_verified_at IS '订阅时对应邮箱的验证时间，UTC';
COMMENT ON COLUMN notification_preference.response_subscribed_at IS '互动类邮件单独订阅确认时间，UTC';
COMMENT ON COLUMN notification_preference.announcement_subscribed_at IS '公告类邮件单独订阅确认时间，UTC';

COMMENT ON TABLE occasion_notice IS '聚会活动与纪念日的站内通知';
COMMENT ON COLUMN occasion_notice.id IS '活动纪念日通知主键';
COMMENT ON COLUMN occasion_notice.member_id IS '关联当前圈子成员关系主键';
COMMENT ON COLUMN occasion_notice.actor_id IS '执行操作的用户主键';
COMMENT ON COLUMN occasion_notice.activity_id IS '关联圈内活动主键';
COMMENT ON COLUMN occasion_notice.anniversary_id IS '关联纪念日主键';
COMMENT ON COLUMN occasion_notice.dedupe_key IS '通知去重键';
COMMENT ON COLUMN occasion_notice.kind IS '活动通知类型，包括报名响应、变更、取消、活动提醒和纪念日提醒';
COMMENT ON COLUMN occasion_notice.body IS '正文，按纯文本处理';
COMMENT ON COLUMN occasion_notice.read_at IS '本人阅读时间，UTC；为空表示未读';
COMMENT ON COLUMN occasion_notice.created_at IS '创建时间，UTC';

COMMENT ON TABLE occasion_reminder IS '圈子成员个人设置的活动与纪念日提醒';
COMMENT ON COLUMN occasion_reminder.id IS '个人事项提醒主键';
COMMENT ON COLUMN occasion_reminder.member_id IS '关联当前圈子成员关系主键';
COMMENT ON COLUMN occasion_reminder.activity_id IS '关联圈内活动主键';
COMMENT ON COLUMN occasion_reminder.anniversary_id IS '关联纪念日主键';
COMMENT ON COLUMN occasion_reminder.enabled IS '是否启用';
COMMENT ON COLUMN occasion_reminder.minutes_before IS '提前提醒的分钟数';
COMMENT ON COLUMN occasion_reminder.last_occurrence IS '最近已处理的提醒发生标识，用于防止重复通知';

COMMENT ON TABLE personal_export_consent IS '共同补充作者授予指定用户的版本级导出授权';
COMMENT ON COLUMN personal_export_consent.contribution_id IS '关联共同补充主键';
COMMENT ON COLUMN personal_export_consent.grantee_id IS '获准导出的用户主键';
COMMENT ON COLUMN personal_export_consent.source_revision IS '获选或授权时来源内容的修订号';
COMMENT ON COLUMN personal_export_consent.granted_at IS '导出授权时间，UTC';

COMMENT ON TABLE personal_recent_search IS '用户本人最近使用的搜索关键词';
COMMENT ON COLUMN personal_recent_search.id IS '个人搜索记录主键';
COMMENT ON COLUMN personal_recent_search.user_id IS '关联用户主键';
COMMENT ON COLUMN personal_recent_search.keyword IS '本人搜索关键词';

COMMENT ON TABLE photo_group_story IS '照片背后的合影故事';
COMMENT ON COLUMN photo_group_story.media_id IS '关联受权限保护的图片标识';
COMMENT ON COLUMN photo_group_story.post_id IS '关联主记录主键';
COMMENT ON COLUMN photo_group_story.contribution_id IS '关联共同补充主键';
COMMENT ON COLUMN photo_group_story.story IS '故事正文，按纯文本处理';
COMMENT ON COLUMN photo_group_story.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN photo_group_story.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE photo_person_tag IS '照片中的人物标记及圈友确认状态';
COMMENT ON COLUMN photo_person_tag.id IS '照片人物标记主键';
COMMENT ON COLUMN photo_person_tag.media_id IS '关联受权限保护的图片标识';
COMMENT ON COLUMN photo_person_tag.post_id IS '关联主记录主键';
COMMENT ON COLUMN photo_person_tag.contribution_id IS '关联共同补充主键';
COMMENT ON COLUMN photo_person_tag.member_id IS '关联当前圈子成员关系主键';
COMMENT ON COLUMN photo_person_tag.creator_id IS '创建者用户主键';
COMMENT ON COLUMN photo_person_tag.person_key IS '同一照片内人物去重标识';
COMMENT ON COLUMN photo_person_tag.name IS '名称';
COMMENT ON COLUMN photo_person_tag.position_x IS '人物标记横坐标，范围 0 至 10000，对应照片宽度比例';
COMMENT ON COLUMN photo_person_tag.position_y IS '人物标记纵坐标，范围 0 至 10000，对应照片高度比例';
COMMENT ON COLUMN photo_person_tag.state IS '人物标记状态：NAMED 自填称呼、PENDING 待本人确认、CONFIRMED 本人已确认';
COMMENT ON COLUMN photo_person_tag.created_at IS '创建时间，UTC';

COMMENT ON TABLE poll_ballot IS '圈子当前成员的一份投票答卷';
COMMENT ON COLUMN poll_ballot.id IS '投票答卷主键';
COMMENT ON COLUMN poll_ballot.poll_id IS '所属圈内投票主键';
COMMENT ON COLUMN poll_ballot.member_id IS '关联当前圈子成员关系主键';
COMMENT ON COLUMN poll_ballot.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN poll_ballot.created_at IS '创建时间，UTC';
COMMENT ON COLUMN poll_ballot.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE poll_choice IS '投票答卷中选中的选项';
COMMENT ON COLUMN poll_choice.id IS '答卷选择关系主键';
COMMENT ON COLUMN poll_choice.ballot_id IS '所属投票答卷主键';
COMMENT ON COLUMN poll_choice.option_id IS '选中的投票选项主键';

COMMENT ON TABLE poll_option IS '圈内投票的候选选项与顺序';
COMMENT ON COLUMN poll_option.id IS '投票选项主键';
COMMENT ON COLUMN poll_option.poll_id IS '所属圈内投票主键';
COMMENT ON COLUMN poll_option.label IS '展示标签';
COMMENT ON COLUMN poll_option.position IS '排列位置';

COMMENT ON COLUMN post.deleted IS '回收站软删除标记';
COMMENT ON COLUMN post.pin_position IS '圈内记录置顶顺序，未置顶为空';

COMMENT ON COLUMN post_draft.mention_user_ids IS '草稿中明确提及的用户标识列表，JSON';



COMMENT ON COLUMN public_social_activity.id IS '公开活动主键';
COMMENT ON COLUMN public_social_activity.activity_key IS '公开活动的随机访问标识';
COMMENT ON COLUMN public_social_activity.author_id IS '内容作者用户主键';
COMMENT ON COLUMN public_social_activity.title IS '标题，按纯文本处理';
COMMENT ON COLUMN public_social_activity.description IS '说明，按纯文本处理';
COMMENT ON COLUMN public_social_activity.starts_at IS '开始时间，UTC';
COMMENT ON COLUMN public_social_activity.ends_at IS '结束时间，UTC';
COMMENT ON COLUMN public_social_activity.location IS '自愿填写的地点描述';
COMMENT ON COLUMN public_social_activity.tags IS '用户自愿填写的标签';
COMMENT ON COLUMN public_social_activity.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN public_social_activity.active IS '是否仍对外开放';
COMMENT ON COLUMN public_social_activity.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN public_social_activity.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN public_social_activity.created_at IS '创建时间，UTC';

COMMENT ON COLUMN record_deletion.id IS '回收站删除来源主键';
COMMENT ON COLUMN record_deletion.post_id IS '关联主记录主键';
COMMENT ON COLUMN record_deletion.contribution_id IS '关联共同补充主键';
COMMENT ON COLUMN record_deletion.target_type IS '回收站目标类型：POST 主记录、CONTRIBUTION 共同补充';
COMMENT ON COLUMN record_deletion.target_id IS '业务目标主键，含义由目标类型决定';
COMMENT ON COLUMN record_deletion.author_id IS '内容作者用户主键';
COMMENT ON COLUMN record_deletion.deleted_by IS '执行删除的用户主键';
COMMENT ON COLUMN record_deletion.reason IS '删除来源：AUTHOR 作者删除、MANAGER 管理员移除';
COMMENT ON COLUMN record_deletion.deleted_at IS '删除时间，UTC';
COMMENT ON COLUMN record_deletion.purge_after IS '允许永久清理的时间，UTC';

COMMENT ON COLUMN record_file_cleanup.storage_key IS '等待清理且无有效引用的私有图片存储标识';
COMMENT ON COLUMN record_file_cleanup.created_at IS '创建时间，UTC';
COMMENT ON COLUMN record_file_cleanup.attempts IS '文件清理已尝试次数';

COMMENT ON COLUMN record_revision.id IS '文字历史版本主键';
COMMENT ON COLUMN record_revision.post_id IS '关联主记录主键';
COMMENT ON COLUMN record_revision.contribution_id IS '关联共同补充主键';
COMMENT ON COLUMN record_revision.target_type IS '文字版本来源类型：POST 主记录、CONTRIBUTION 共同补充';
COMMENT ON COLUMN record_revision.target_id IS '业务目标主键，含义由目标类型决定';
COMMENT ON COLUMN record_revision.author_id IS '内容作者用户主键';
COMMENT ON COLUMN record_revision.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN record_revision.title IS '标题，按纯文本处理';
COMMENT ON COLUMN record_revision.body IS '正文，按纯文本处理';
COMMENT ON COLUMN record_revision.occurred_on IS '事情实际发生日期';
COMMENT ON COLUMN record_revision.time_label IS '模糊的事情发生时间描述';
COMMENT ON COLUMN record_revision.location IS '自愿填写的地点描述';
COMMENT ON COLUMN record_revision.link_url IS '外部 HTTP 或 HTTPS 链接';
COMMENT ON COLUMN record_revision.changed_at IS '文字版本变更时间，UTC';
COMMENT ON COLUMN record_revision.change_kind IS '文字版本变更类型';
COMMENT ON COLUMN record_revision.restored_from_id IS '恢复操作所依据的历史版本主键';

COMMENT ON TABLE shared_item IS '圈内共享物品与当前保管人';
COMMENT ON COLUMN shared_item.id IS '共享物品主键';
COMMENT ON COLUMN shared_item.circle_id IS '所属圈子主键';
COMMENT ON COLUMN shared_item.owner_id IS '所有者用户主键';
COMMENT ON COLUMN shared_item.custodian_id IS '当前物品保管人用户主键';
COMMENT ON COLUMN shared_item.name IS '名称';
COMMENT ON COLUMN shared_item.description IS '说明，按纯文本处理';
COMMENT ON COLUMN shared_item.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN shared_item.deleted IS '是否已逻辑删除';
COMMENT ON COLUMN shared_item.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN shared_item.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN shared_item.created_at IS '创建时间，UTC';
COMMENT ON COLUMN shared_item.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE shared_item_handover IS '共享物品借出、归还及延期的交接留痕';
COMMENT ON COLUMN shared_item_handover.id IS '物品交接主键';
COMMENT ON COLUMN shared_item_handover.loan_id IS '所属借用记录主键';
COMMENT ON COLUMN shared_item_handover.actor_id IS '执行操作的用户主键';
COMMENT ON COLUMN shared_item_handover.kind IS '交接类型：OUT 借出、RETURN 归还、EXTEND 延期';
COMMENT ON COLUMN shared_item_handover.note IS '补充说明，按纯文本处理';
COMMENT ON COLUMN shared_item_handover.previous_due_on IS '延期前的约定归还日期';
COMMENT ON COLUMN shared_item_handover.due_on IS '约定归还日期，按北京时间日历';
COMMENT ON COLUMN shared_item_handover.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN shared_item_handover.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN shared_item_handover.created_at IS '创建时间，UTC';

COMMENT ON TABLE shared_item_loan IS '共享物品的借用申请、期限与状态';
COMMENT ON COLUMN shared_item_loan.id IS '物品借用主键';
COMMENT ON COLUMN shared_item_loan.item_id IS '所属共享物品主键';
COMMENT ON COLUMN shared_item_loan.borrower_id IS '借用者用户主键';
COMMENT ON COLUMN shared_item_loan.starts_on IS '借用开始日期，按北京时间日历';
COMMENT ON COLUMN shared_item_loan.due_on IS '约定归还日期，按北京时间日历';
COMMENT ON COLUMN shared_item_loan.note IS '补充说明，按纯文本处理';
COMMENT ON COLUMN shared_item_loan.status IS '借用状态：PENDING 待审、APPROVED 同意、REJECTED 拒绝、CANCELLED 取消、BORROWED 借出、RETURNED 归还';
COMMENT ON COLUMN shared_item_loan.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN shared_item_loan.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN shared_item_loan.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN shared_item_loan.created_at IS '创建时间，UTC';
COMMENT ON COLUMN shared_item_loan.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE shared_item_notice IS '共享物品借还与到期的站内提醒';
COMMENT ON COLUMN shared_item_notice.id IS '物品提醒主键';
COMMENT ON COLUMN shared_item_notice.loan_id IS '所属借用记录主键';
COMMENT ON COLUMN shared_item_notice.recipient_id IS '通知接收者用户主键';
COMMENT ON COLUMN shared_item_notice.kind IS '借还提醒类型，包括申请、审批、取消、借出、归还、延期和到期';
COMMENT ON COLUMN shared_item_notice.event_key IS '通知事件去重标识';
COMMENT ON COLUMN shared_item_notice.due_on IS '约定归还日期，按北京时间日历';
COMMENT ON COLUMN shared_item_notice.read_at IS '本人阅读时间，UTC；为空表示未读';
COMMENT ON COLUMN shared_item_notice.created_at IS '创建时间，UTC';

COMMENT ON TABLE shared_item_photo IS '共享物品及交接记录的私有照片';
COMMENT ON COLUMN shared_item_photo.id IS '物品照片主键';
COMMENT ON COLUMN shared_item_photo.item_id IS '所属共享物品主键';
COMMENT ON COLUMN shared_item_photo.handover_id IS '关联交接记录主键，物品展示照片为空';
COMMENT ON COLUMN shared_item_photo.uploader_id IS '上传者用户主键';
COMMENT ON COLUMN shared_item_photo.storage_key IS '私有文件存储标识，不直接暴露真实路径';
COMMENT ON COLUMN shared_item_photo.content_type IS '文件 MIME 类型';
COMMENT ON COLUMN shared_item_photo.file_size IS '文件大小，字节';
COMMENT ON COLUMN shared_item_photo.width IS '图片宽度，像素';
COMMENT ON COLUMN shared_item_photo.height IS '图片高度，像素';
COMMENT ON COLUMN shared_item_photo.sort_index IS '照片展示顺序';
COMMENT ON COLUMN shared_item_photo.created_at IS '创建时间，UTC';

COMMENT ON COLUMN site_announcement.id IS '站点公告主键';
COMMENT ON COLUMN site_announcement.creator_id IS '创建者用户主键';
COMMENT ON COLUMN site_announcement.updated_by IS '最近更新者用户主键';
COMMENT ON COLUMN site_announcement.title IS '标题，按纯文本处理';
COMMENT ON COLUMN site_announcement.summary IS '公告摘要，纯文本';
COMMENT ON COLUMN site_announcement.body IS '正文，按纯文本处理';
COMMENT ON COLUMN site_announcement.kind IS '公告类型：UPDATE 功能更新、NOTICE 站点通知';
COMMENT ON COLUMN site_announcement.status IS '公告状态：DRAFT 草稿、PUBLISHED 已发布、WITHDRAWN 已撤回';
COMMENT ON COLUMN site_announcement.occurred_on IS '事情实际发生日期';
COMMENT ON COLUMN site_announcement.published_at IS '实际发布时间，UTC';
COMMENT ON COLUMN site_announcement.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN site_announcement.historical IS '是否为历史补录公告';
COMMENT ON COLUMN site_announcement.source_key IS '历史公告来源去重标识';
COMMENT ON COLUMN site_announcement.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN site_announcement.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';
COMMENT ON COLUMN site_announcement.created_at IS '创建时间，UTC';
COMMENT ON COLUMN site_announcement.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE site_feedback IS '用户向站点提交的问题反馈';
COMMENT ON COLUMN site_feedback.id IS '问题反馈主键';
COMMENT ON COLUMN site_feedback.user_id IS '关联用户主键';
COMMENT ON COLUMN site_feedback.category IS '反馈分类：DISPLAY_ISSUE 显示问题、OPERATION_FAILURE 操作失败、FEATURE_SUGGESTION 功能建议';
COMMENT ON COLUMN site_feedback.description IS '说明，按纯文本处理';
COMMENT ON COLUMN site_feedback.page_path IS '反馈发生的站内页面路径';
COMMENT ON COLUMN site_feedback.screenshot_bytes IS '用户主动提交并经处理的反馈截图字节';
COMMENT ON COLUMN site_feedback.status IS '反馈状态：PENDING 待处理、PROCESSING 处理中、RESOLVED 已解决';
COMMENT ON COLUMN site_feedback.created_at IS '创建时间，UTC';
COMMENT ON COLUMN site_feedback.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE site_feedback_message IS '问题反馈中的用户补充与管理员回复';
COMMENT ON COLUMN site_feedback_message.id IS '反馈留言主键';
COMMENT ON COLUMN site_feedback_message.feedback_id IS '所属问题反馈主键';
COMMENT ON COLUMN site_feedback_message.user_id IS '关联用户主键';
COMMENT ON COLUMN site_feedback_message.author_role IS '留言者身份：USER 用户、ADMIN 管理员';
COMMENT ON COLUMN site_feedback_message.body IS '正文，按纯文本处理';
COMMENT ON COLUMN site_feedback_message.created_at IS '创建时间，UTC';

COMMENT ON TABLE site_operations_backup IS '站点数据库与私有文件的成对备份任务';
COMMENT ON COLUMN site_operations_backup.id IS '备份任务主键';
COMMENT ON COLUMN site_operations_backup.actor_id IS '执行操作的用户主键';
COMMENT ON COLUMN site_operations_backup.status IS '备份状态：QUEUED 排队、RUNNING 运行、SUCCEEDED 成功、FAILED 失败、VERIFYING 校验中、EXPIRED 到期';
COMMENT ON COLUMN site_operations_backup.verification IS '备份完整性验证状态';
COMMENT ON COLUMN site_operations_backup.bytes IS '备份文件总大小，字节';
COMMENT ON COLUMN site_operations_backup.table_count IS '纳入任务的业务表数量';
COMMENT ON COLUMN site_operations_backup.row_count IS '业务数据总行数';
COMMENT ON COLUMN site_operations_backup.file_count IS '私有文件数量';
COMMENT ON COLUMN site_operations_backup.created_at IS '创建时间，UTC';
COMMENT ON COLUMN site_operations_backup.completed_at IS '完成时间，UTC';
COMMENT ON COLUMN site_operations_backup.expires_at IS '到期时间，UTC';
COMMENT ON COLUMN site_operations_backup.verified_at IS '备份最近校验时间，UTC';
COMMENT ON COLUMN site_operations_backup.result IS '任务执行结果摘要，不记录敏感凭据';

COMMENT ON TABLE site_operations_drill IS '站点备份的隔离恢复演练记录';
COMMENT ON COLUMN site_operations_drill.id IS '恢复演练主键';
COMMENT ON COLUMN site_operations_drill.backup_id IS '关联备份任务标识';
COMMENT ON COLUMN site_operations_drill.actor_id IS '执行操作的用户主键';
COMMENT ON COLUMN site_operations_drill.status IS '演练状态：QUEUED 排队、RUNNING 运行、SUCCEEDED 成功、FAILED 失败、EXPIRED 到期';
COMMENT ON COLUMN site_operations_drill.created_at IS '创建时间，UTC';
COMMENT ON COLUMN site_operations_drill.completed_at IS '完成时间，UTC';
COMMENT ON COLUMN site_operations_drill.expires_at IS '到期时间，UTC';
COMMENT ON COLUMN site_operations_drill.table_count IS '纳入任务的业务表数量';
COMMENT ON COLUMN site_operations_drill.row_count IS '业务数据总行数';
COMMENT ON COLUMN site_operations_drill.file_count IS '私有文件数量';
COMMENT ON COLUMN site_operations_drill.result IS '任务执行结果摘要，不记录敏感凭据';

COMMENT ON TABLE site_operations_fault IS '经过脱敏的站点运行故障记录';
COMMENT ON COLUMN site_operations_fault.id IS '运行故障主键';
COMMENT ON COLUMN site_operations_fault.category IS '故障分类：API 接口、UPLOAD 上传、MAIL 邮件';
COMMENT ON COLUMN site_operations_fault.code IS '脱敏后的故障代码';
COMMENT ON COLUMN site_operations_fault.route IS '脱敏后的站内请求路径';
COMMENT ON COLUMN site_operations_fault.request_id IS '关联请求追踪标识，不保存请求正文和凭据';
COMMENT ON COLUMN site_operations_fault.created_at IS '创建时间，UTC';

COMMENT ON TABLE site_operations_settings IS '站点维护状态与备份保留配置';
COMMENT ON COLUMN site_operations_settings.id IS '站点运维设置单例主键';
COMMENT ON COLUMN site_operations_settings.enabled IS '是否启用站点维护限制';
COMMENT ON COLUMN site_operations_settings.mode IS '维护模式：READ_ONLY 只读、PAUSE_UPLOADS 暂停上传、UNAVAILABLE 暂不可用';
COMMENT ON COLUMN site_operations_settings.message IS '展示给用户的维护提示，纯文本';
COMMENT ON COLUMN site_operations_settings.retention_days IS '备份保留天数';
COMMENT ON COLUMN site_operations_settings.revision IS '乐观锁修订号，用于防止并发覆盖';
COMMENT ON COLUMN site_operations_settings.updated_at IS '最近更新时间，UTC';

COMMENT ON TABLE social_identity IS '公开社交作者的随机身份标识';
COMMENT ON COLUMN social_identity.user_id IS '公开身份所属用户主键';
COMMENT ON COLUMN social_identity.author_key IS '公开作者随机标识，不直接暴露内部用户主键';

COMMENT ON TABLE social_preference IS '用户的私信接收范围与公开兴趣设置';
COMMENT ON COLUMN social_preference.user_id IS '社交偏好所属用户主键';
COMMENT ON COLUMN social_preference.receive_mode IS '私信接收范围：REQUESTS 消息请求、CIRCLE 共同圈友、NOBODY 不接收';
COMMENT ON COLUMN social_preference.interests IS '用户自愿填写的兴趣';

COMMENT ON TABLE time_capsule IS '个人、赠友与多人封存的时间胶囊';
COMMENT ON COLUMN time_capsule.id IS '时间胶囊主键';
COMMENT ON COLUMN time_capsule.creator_id IS '创建者用户主键';
COMMENT ON COLUMN time_capsule.circle_id IS '所属圈子主键';
COMMENT ON COLUMN time_capsule.mode IS '胶囊类型：SELF 个人、FRIENDS 赠友、GROUP 多人共同封存';
COMMENT ON COLUMN time_capsule.title IS '标题，按纯文本处理';
COMMENT ON COLUMN time_capsule.opens_on IS '胶囊开启日期，按北京时间日历';
COMMENT ON COLUMN time_capsule.opens_at IS '按北京时间开启日折算的 UTC 开启时间';
COMMENT ON COLUMN time_capsule.created_at IS '创建时间，UTC';
COMMENT ON COLUMN time_capsule.notified_at IS '胶囊到期提醒已处理时间，UTC';
COMMENT ON COLUMN time_capsule.request_key IS '客户端提供的幂等请求标识';
COMMENT ON COLUMN time_capsule.request_hash IS '幂等请求内容散列，用于拒绝同键不同内容';



