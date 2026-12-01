-- 仅补齐 V79 业务结构缺失的中文注释；不改历史迁移、数据、索引和约束。
-- MODIFY COLUMN 完整保留原字段定义；同表修改合并执行。

ALTER TABLE `activity_rsvp`
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '活动报名主键',
  MODIFY COLUMN `activity_id` bigint NOT NULL COMMENT '关联圈内活动主键',
  MODIFY COLUMN `member_id` bigint NOT NULL COMMENT '关联当前圈子成员关系主键',
  MODIFY COLUMN `response` varchar(20) NOT NULL COMMENT '活动报名响应：GOING 参加、TENTATIVE 待定、DECLINED 不参加',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `admin_audit`
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '管理审计主键',
  MODIFY COLUMN `actor_id` bigint NOT NULL COMMENT '执行操作的用户主键',
  MODIFY COLUMN `announcement_id` bigint DEFAULT NULL COMMENT '关联站点公告主键',
  MODIFY COLUMN `action` varchar(40) NOT NULL COMMENT '管理员执行的公告或运维操作类型',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `operations_target` varchar(36) DEFAULT NULL COMMENT '关联运维操作目标标识';

ALTER TABLE `announcement_read`
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '公告已读关系主键',
  MODIFY COLUMN `announcement_id` bigint NOT NULL COMMENT '关联站点公告主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `read_revision` bigint NOT NULL COMMENT '已读公告的内容修订号',
  MODIFY COLUMN `read_at` datetime(6) NOT NULL COMMENT '本人阅读时间，UTC';

ALTER TABLE `author_follow`
  COMMENT = '用户对公开作者的关注关系',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '作者关注关系主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '发起关注的用户主键',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '被关注作者用户主键',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `capsule_entry`
  COMMENT = '时间胶囊内已封存的文字内容',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '胶囊封存内容主键',
  MODIFY COLUMN `capsule_id` bigint NOT NULL COMMENT '所属时间胶囊主键',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '内容作者用户主键',
  MODIFY COLUMN `body` text NOT NULL COMMENT '胶囊中已封存的文字，开启前按封存权限读取',
  MODIFY COLUMN `sealed_at` datetime(6) NOT NULL COMMENT '内容封存时间，UTC',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容';

ALTER TABLE `capsule_notice`
  COMMENT = '时间胶囊邀请与到期的站内提醒',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '胶囊通知主键',
  MODIFY COLUMN `capsule_id` bigint NOT NULL COMMENT '所属时间胶囊主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '胶囊通知接收者用户主键',
  MODIFY COLUMN `kind` varchar(24) NOT NULL COMMENT '胶囊通知类型：INVITED 获邀、OPENED 已开启',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `read_at` datetime(6) DEFAULT NULL COMMENT '本人阅读时间，UTC；为空表示未读';

ALTER TABLE `capsule_participant`
  COMMENT = '时间胶囊参与者与封存权限',
  MODIFY COLUMN `capsule_id` bigint NOT NULL COMMENT '所属时间胶囊主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `member_id` bigint DEFAULT NULL COMMENT '关联当前圈子成员关系主键',
  MODIFY COLUMN `can_write` tinyint(1) NOT NULL COMMENT '是否允许向胶囊封存内容';

ALTER TABLE `checklist_item`
  COMMENT = '圈子共享清单的事项、认领与完成记录',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '清单事项主键',
  MODIFY COLUMN `list_id` bigint NOT NULL COMMENT '所属共享清单主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `title` varchar(100) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `note` varchar(2000) NOT NULL COMMENT '补充说明，按纯文本处理',
  MODIFY COLUMN `due_on` date DEFAULT NULL COMMENT '约定归还日期，按北京时间日历',
  MODIFY COLUMN `assignee_member_id` bigint DEFAULT NULL COMMENT '事项认领者的当前圈子成员关系主键，未认领为空',
  MODIFY COLUMN `status` varchar(10) NOT NULL DEFAULT 'OPEN' COMMENT '事项状态：OPEN 待完成、DONE 已完成',
  MODIFY COLUMN `completed_at` datetime(6) DEFAULT NULL COMMENT '完成时间，UTC',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否已逻辑删除',
  MODIFY COLUMN `memory_post_id` bigint DEFAULT NULL COMMENT '事项转换生成的共同回忆主键',
  MODIFY COLUMN `memory_hash` varchar(64) DEFAULT NULL COMMENT '事项转为共同回忆时的内容指纹，防止冲突重试',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `circle_activity`
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '圈内活动主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `title` varchar(80) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `description` varchar(2000) NOT NULL DEFAULT '' COMMENT '说明，按纯文本处理',
  MODIFY COLUMN `location` varchar(80) NOT NULL DEFAULT '' COMMENT '自愿填写的地点描述',
  MODIFY COLUMN `status` varchar(20) NOT NULL DEFAULT 'PLANNED' COMMENT '活动状态：PLANNED 计划中、COMPLETED 已完成、CANCELLED 已取消',
  MODIFY COLUMN `cancel_reason` varchar(300) NOT NULL DEFAULT '' COMMENT '活动取消原因',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC',
  MODIFY COLUMN `registration_deadline` datetime(6) DEFAULT NULL COMMENT '报名截止时间，UTC；为空时按活动规则处理';

ALTER TABLE `circle_anniversary`
  COMMENT = '圈子纪念日与周年回顾',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '圈子纪念日主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `title` varchar(80) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `description` varchar(2000) NOT NULL DEFAULT '' COMMENT '说明，按纯文本处理',
  MODIFY COLUMN `occurred_on` date NOT NULL COMMENT '事情实际发生日期',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `circle_checklist`
  COMMENT = '圈内共享事项清单',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '共享清单主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `title` varchar(80) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `description` varchar(1000) NOT NULL COMMENT '说明，按纯文本处理',
  MODIFY COLUMN `category` varchar(20) NOT NULL COMMENT '清单分类：WISH 心愿、PREPARATION 筹备',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否已逻辑删除',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `circle_file`
  COMMENT = '圈子文件库的文件条目与当前版本',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '圈子文件主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `title` varchar(120) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `category` varchar(16) NOT NULL COMMENT '文件分类：ITINERARY 行程、GUIDE 攻略、RECEIPT 票据、REFERENCE 资料',
  MODIFY COLUMN `description` varchar(2000) NOT NULL DEFAULT '' COMMENT '说明，按纯文本处理',
  MODIFY COLUMN `post_id` bigint DEFAULT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `activity_id` bigint DEFAULT NULL COMMENT '关联圈内活动主键',
  MODIFY COLUMN `current_version` int NOT NULL DEFAULT '1' COMMENT '当前文件版本号',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否已逻辑删除',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `circle_file_version`
  COMMENT = '圈子文件的不可覆盖历史版本与私有存储信息',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '文件版本主键',
  MODIFY COLUMN `file_id` bigint NOT NULL COMMENT '所属圈子文件主键',
  MODIFY COLUMN `version_number` int NOT NULL COMMENT '不可覆盖的文件版本序号',
  MODIFY COLUMN `uploader_id` bigint NOT NULL COMMENT '上传者用户主键',
  MODIFY COLUMN `original_filename` varchar(180) NOT NULL COMMENT '清理后的原始文件名，仅用于展示和下载',
  MODIFY COLUMN `storage_key` varchar(80) NOT NULL COMMENT '私有文件存储标识，不直接暴露真实路径',
  MODIFY COLUMN `content_type` varchar(120) NOT NULL COMMENT '文件 MIME 类型',
  MODIFY COLUMN `file_size` bigint NOT NULL COMMENT '文件大小，字节',
  MODIFY COLUMN `sha256` varchar(64) NOT NULL COMMENT '文件内容的 SHA-256 摘要',
  MODIFY COLUMN `note` varchar(1000) NOT NULL DEFAULT '' COMMENT '补充说明，按纯文本处理',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `circle_footprint`
  COMMENT = '圈子共同足迹与自愿填写的位置故事',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '圈子足迹主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `title` varchar(100) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `story` varchar(2000) NOT NULL DEFAULT '' COMMENT '故事正文，按纯文本处理',
  MODIFY COLUMN `label` varchar(120) NOT NULL COMMENT '自愿填写的地点标签',
  MODIFY COLUMN `precision_level` varchar(8) NOT NULL COMMENT '地点精度：CITY 城市、AREA 区域、PLACE 地点',
  MODIFY COLUMN `latitude` decimal(8,5) NOT NULL COMMENT '纬度，按精度设置保存',
  MODIFY COLUMN `longitude` decimal(9,5) NOT NULL COMMENT '经度，按精度设置保存',
  MODIFY COLUMN `occurred_on` date DEFAULT NULL COMMENT '事情实际发生日期',
  MODIFY COLUMN `post_id` bigint DEFAULT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `activity_id` bigint DEFAULT NULL COMMENT '关联圈内活动主键',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `circle_footprint_route`
  COMMENT = '圈子共同足迹路线',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '足迹路线主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `title` varchar(100) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `description` varchar(2000) NOT NULL DEFAULT '' COMMENT '说明，按纯文本处理',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `circle_footprint_route_stop`
  COMMENT = '足迹路线中的有序地点',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '路线站点主键',
  MODIFY COLUMN `route_id` bigint NOT NULL COMMENT '所属足迹路线主键',
  MODIFY COLUMN `footprint_id` bigint NOT NULL COMMENT '关联足迹主键',
  MODIFY COLUMN `position` int NOT NULL COMMENT '排列位置';

ALTER TABLE `circle_introduction`
  COMMENT = '圈子成员自愿发布的自我介绍',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '圈友介绍主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `member_id` bigint NOT NULL COMMENT '关联当前圈子成员关系主键',
  MODIFY COLUMN `name` varchar(40) NOT NULL COMMENT '本人希望在该圈展示的称呼',
  MODIFY COLUMN `relationship` varchar(150) NOT NULL COMMENT '本人填写的圈内关系说明',
  MODIFY COLUMN `about` varchar(600) NOT NULL COMMENT '自愿填写的个人介绍',
  MODIFY COLUMN `interests` varchar(200) NOT NULL COMMENT '用户自愿填写的兴趣',
  MODIFY COLUMN `published` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否由本人主动发布',
  MODIFY COLUMN `revision` bigint NOT NULL COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `updated_at` timestamp NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `circle_join_request`
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '入圈申请主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `invite_id` bigint NOT NULL COMMENT '申请所使用的邀请主键',
  MODIFY COLUMN `applicant_id` bigint NOT NULL COMMENT '申请入圈的用户主键',
  MODIFY COLUMN `message` varchar(200) NOT NULL COMMENT '申请留言，纯文本',
  MODIFY COLUMN `status` varchar(20) NOT NULL DEFAULT 'PENDING' COMMENT '申请状态：PENDING 待审、APPROVED 已批准、REJECTED 已拒绝、WITHDRAWN 已撤回、CANCELLED 已取消、EXPIRED 已过期',
  MODIFY COLUMN `reviewer_id` bigint DEFAULT NULL COMMENT '审核者用户主键',
  MODIFY COLUMN `review_note` varchar(200) NOT NULL DEFAULT '' COMMENT '审核处理说明',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `resolved_at` datetime(6) DEFAULT NULL COMMENT '申请处理时间，UTC',
  MODIFY COLUMN `result_read_at` datetime(6) DEFAULT NULL COMMENT '申请人阅读处理结果的时间，UTC';

ALTER TABLE `circle_member_action`
  COMMENT = '圈子成员角色、移除、退出和圈主转让的操作审计',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '成员操作审计主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `actor_id` bigint NOT NULL COMMENT '执行操作的用户主键',
  MODIFY COLUMN `member_id` bigint NOT NULL COMMENT '被操作成员的用户主键，关联 app_user.id',
  MODIFY COLUMN `action` varchar(24) NOT NULL COMMENT '成员操作：ROLE_CHANGED 角色调整、MEMBER_REMOVED 移除、MEMBER_LEFT 退出、OWNER_TRANSFERRED 转让圈主',
  MODIFY COLUMN `reason` varchar(200) NOT NULL COMMENT '原因说明',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `circle_notification_mute`
  COMMENT = '按当前成员关系保存的圈子免打扰设置',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '圈子免打扰配置主键',
  MODIFY COLUMN `member_id` bigint NOT NULL COMMENT '关联当前圈子成员关系主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `muted_until` datetime(6) DEFAULT NULL COMMENT '圈子免打扰截止时间，UTC；为空表示持续免打扰';

ALTER TABLE `circle_poll`
  COMMENT = '圈内投票主题与参与规则',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '圈内投票主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `question` varchar(100) NOT NULL COMMENT '投票问题，纯文本',
  MODIFY COLUMN `multiple` tinyint(1) NOT NULL COMMENT '是否允许多选',
  MODIFY COLUMN `closes_at` datetime(6) NOT NULL COMMENT '投票截止时间，UTC',
  MODIFY COLUMN `allow_change` tinyint(1) NOT NULL COMMENT '是否允许在截止前修改投票',
  MODIFY COLUMN `results_visibility` varchar(20) NOT NULL COMMENT '投票结果可见规则：ALWAYS 始终、AFTER_VOTE 投票后、AFTER_CLOSE 截止后',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `circle_welcome`
  COMMENT = '圈子欢迎页与相处约定',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '欢迎页所属圈子主键，每圈一份',
  MODIFY COLUMN `title` varchar(80) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `introduction` varchar(3000) NOT NULL COMMENT '圈子欢迎介绍，纯文本',
  MODIFY COLUMN `relationships` varchar(1500) NOT NULL COMMENT '圈子关系背景说明，纯文本',
  MODIFY COLUMN `conventions` varchar(3000) NOT NULL COMMENT '圈子成员约定，纯文本',
  MODIFY COLUMN `revision` bigint NOT NULL COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `updated_at` timestamp NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `circle_welcome_feature`
  COMMENT = '圈子欢迎页精选回忆及展示顺序',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '欢迎页精选记录主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `note` varchar(200) NOT NULL COMMENT '补充说明，按纯文本处理',
  MODIFY COLUMN `position_index` int NOT NULL COMMENT '展示顺序';

ALTER TABLE `comment_entry`
  MODIFY COLUMN `reply_to_comment_id` bigint DEFAULT NULL COMMENT '直接回复的评论主键',
  MODIFY COLUMN `thread_root_id` bigint DEFAULT NULL COMMENT '讨论串最初评论主键';

ALTER TABLE `content_mention`
  COMMENT = '记录、评论和共同补充中的用户提及关系',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '用户提及关系主键',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `target_type` varchar(20) NOT NULL COMMENT '提及来源类型：POST 主记录、COMMENT 评论、CONTRIBUTION 共同补充',
  MODIFY COLUMN `activity_id` bigint NOT NULL COMMENT '提及来源主键，由 target_type 区分记录、评论或共同补充；不是聚会活动主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键';

ALTER TABLE `content_write_operation`
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '幂等写入回执主键',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '内容作者用户主键',
  MODIFY COLUMN `request_key` varchar(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `operation` varchar(100) NOT NULL COMMENT '幂等写入操作类型',
  MODIFY COLUMN `fingerprint` varchar(64) NOT NULL COMMENT '请求内容指纹，用于识别相同操作与冲突重试',
  MODIFY COLUMN `result_id` bigint NOT NULL COMMENT '幂等写入返回的结果主键',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `direct_conversation`
  COMMENT = '两位用户之间的私信会话与消息请求状态',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '私信会话主键',
  MODIFY COLUMN `lower_user_id` bigint NOT NULL COMMENT '会话双方中较小的用户主键，用于规范唯一用户对',
  MODIFY COLUMN `upper_user_id` bigint NOT NULL COMMENT '会话双方中较大的用户主键，用于规范唯一用户对',
  MODIFY COLUMN `requester_id` bigint NOT NULL COMMENT '发起私信消息请求的用户主键',
  MODIFY COLUMN `status` varchar(12) NOT NULL COMMENT '私信状态：PENDING 待接受、ACCEPTED 已接受、DECLINED 已谢绝、REFUSED 已拒绝',
  MODIFY COLUMN `lower_read_id` bigint NOT NULL DEFAULT '0' COMMENT '较小用户主键一方已读到的消息主键，初始为零',
  MODIFY COLUMN `upper_read_id` bigint NOT NULL DEFAULT '0' COMMENT '较大用户主键一方已读到的消息主键，初始为零',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `direct_message`
  COMMENT = '私信会话中的文本消息',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '私信消息主键',
  MODIFY COLUMN `conversation_id` bigint NOT NULL COMMENT '所属私信会话主键',
  MODIFY COLUMN `sender_id` bigint NOT NULL COMMENT '私信发送者用户主键',
  MODIFY COLUMN `body` varchar(2000) NOT NULL COMMENT '正文，按纯文本处理',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `removed` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否已移除该消息内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `direct_message_report`
  COMMENT = '私信举报、内容快照与审核记录',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '私信举报主键',
  MODIFY COLUMN `reporter_id` bigint NOT NULL COMMENT '举报者用户主键',
  MODIFY COLUMN `message_id` bigint NOT NULL COMMENT '被举报私信消息主键',
  MODIFY COLUMN `target_user_id` bigint NOT NULL COMMENT '被举报用户主键',
  MODIFY COLUMN `body_snapshot` varchar(2000) NOT NULL COMMENT '举报时保存的消息正文快照',
  MODIFY COLUMN `reason` varchar(20) NOT NULL COMMENT '举报类别：SPAM 垃圾信息、HARASSMENT 骚扰、PRIVACY 隐私、OTHER 其他',
  MODIFY COLUMN `details` varchar(1000) NOT NULL DEFAULT '' COMMENT '举报补充说明',
  MODIFY COLUMN `status` varchar(12) NOT NULL DEFAULT 'PENDING' COMMENT '举报状态：PENDING 待审核、ACTIONED 已处置、DISMISSED 已驳回',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `reviewer_id` bigint DEFAULT NULL COMMENT '审核者用户主键',
  MODIFY COLUMN `reviewed_at` datetime(6) DEFAULT NULL COMMENT '审核时间，UTC',
  MODIFY COLUMN `review_note` varchar(500) NOT NULL DEFAULT '' COMMENT '审核处理说明';

ALTER TABLE `discovery_entry`
  COMMENT = '经作者明确公开授权的发现页记录索引',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '发现页索引主键',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `tags` varchar(160) NOT NULL DEFAULT '' COMMENT '用户自愿填写的标签',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `gathering_ledger`
  COMMENT = '圈内聚会与出游的费用账本',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '聚会账本主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `title` varchar(80) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `description` varchar(500) NOT NULL COMMENT '说明，按纯文本处理',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `homepage_preference`
  COMMENT = '用户个人首页的圈子、类型和密度偏好',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '首页偏好所属用户主键',
  MODIFY COLUMN `favorite_circle_ids` varchar(4000) NOT NULL DEFAULT '' COMMENT '首页常用圈子标识列表，JSON',
  MODIFY COLUMN `circle_id` bigint DEFAULT NULL COMMENT '本人首页当前圈子筛选，未指定为空',
  MODIFY COLUMN `kind` varchar(12) NOT NULL DEFAULT 'ALL' COMMENT '首页类型筛选：ALL 全部、NOTE 日常、MEMORY 回忆、PHOTOS 照片',
  MODIFY COLUMN `density` varchar(8) NOT NULL DEFAULT 'COMPACT' COMMENT '首页展示密度：COMPACT 紧凑、LARGE 大图',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '最近更新时间，UTC';

ALTER TABLE `homepage_recent_visit`
  COMMENT = '用户本人最近浏览的记录',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `viewed_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '最近浏览时间，UTC';

ALTER TABLE `join_request_read`
  COMMENT = '圈子管理成员对入圈申请的已读记录',
  MODIFY COLUMN `member_id` bigint NOT NULL COMMENT '关联当前圈子成员关系主键',
  MODIFY COLUMN `request_id` bigint NOT NULL COMMENT '已读的入圈申请主键，关联 circle_join_request.id',
  MODIFY COLUMN `read_at` datetime(6) NOT NULL COMMENT '本人阅读时间，UTC';

ALTER TABLE `ledger_expense`
  COMMENT = '聚会账本支出与作废留痕',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '账本支出主键',
  MODIFY COLUMN `ledger_id` bigint NOT NULL COMMENT '所属聚会账本主键',
  MODIFY COLUMN `purpose` varchar(100) NOT NULL COMMENT '支出用途',
  MODIFY COLUMN `amount_cents` bigint NOT NULL COMMENT '金额，单位为人民币分，避免浮点误差',
  MODIFY COLUMN `payer_id` bigint NOT NULL COMMENT '实际垫付费用的用户主键',
  MODIFY COLUMN `recorded_by` bigint NOT NULL COMMENT '记录支出的用户主键',
  MODIFY COLUMN `occurred_on` date NOT NULL COMMENT '事情实际发生日期',
  MODIFY COLUMN `split_mode` varchar(10) NOT NULL COMMENT '费用分摊方式：EQUAL 均分、CUSTOM 自定义金额',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC',
  MODIFY COLUMN `voided_by` bigint DEFAULT NULL COMMENT '作废支出的用户主键',
  MODIFY COLUMN `voided_at` datetime(6) DEFAULT NULL COMMENT '支出作废时间，UTC',
  MODIFY COLUMN `void_reason` varchar(300) NOT NULL DEFAULT '' COMMENT '作废支出的原因';

ALTER TABLE `ledger_expense_share`
  COMMENT = '账本每笔支出的个人分摊金额',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '费用分摊主键',
  MODIFY COLUMN `ledger_id` bigint NOT NULL COMMENT '所属聚会账本主键',
  MODIFY COLUMN `expense_id` bigint NOT NULL COMMENT '所属账本支出主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `amount_cents` bigint NOT NULL COMMENT '金额，单位为人民币分，避免浮点误差';

ALTER TABLE `ledger_participant`
  COMMENT = '聚会账本的参与者及显示名称',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '账本参与者主键',
  MODIFY COLUMN `ledger_id` bigint NOT NULL COMMENT '所属聚会账本主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `display_name` varchar(120) NOT NULL COMMENT '账本中保存的参与者显示名称';

ALTER TABLE `ledger_settlement`
  COMMENT = '聚会账本已确认还款与撤销记录',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '还款确认主键',
  MODIFY COLUMN `ledger_id` bigint NOT NULL COMMENT '所属聚会账本主键',
  MODIFY COLUMN `from_user_id` bigint NOT NULL COMMENT '还款付款方用户主键',
  MODIFY COLUMN `to_user_id` bigint NOT NULL COMMENT '还款收款方用户主键',
  MODIFY COLUMN `amount_cents` bigint NOT NULL COMMENT '金额，单位为人民币分，避免浮点误差',
  MODIFY COLUMN `note` varchar(300) NOT NULL DEFAULT '' COMMENT '补充说明，按纯文本处理',
  MODIFY COLUMN `confirmed_by` bigint NOT NULL COMMENT '确认还款的用户主键',
  MODIFY COLUMN `confirmed_at` datetime(6) NOT NULL COMMENT '还款确认时间，UTC',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `reversed_by` bigint DEFAULT NULL COMMENT '撤销还款确认的用户主键',
  MODIFY COLUMN `reversed_at` datetime(6) DEFAULT NULL COMMENT '撤销还款确认的时间，UTC',
  MODIFY COLUMN `reverse_reason` varchar(300) NOT NULL DEFAULT '' COMMENT '撤销还款确认的原因';

ALTER TABLE `media_asset`
  MODIFY COLUMN `capsule_entry_id` bigint DEFAULT NULL COMMENT '关联时间胶囊封存内容主键',
  MODIFY COLUMN `memory_call_submission_id` bigint DEFAULT NULL COMMENT '关联回忆征集投稿主键';

ALTER TABLE `memory_book`
  COMMENT = '个人或圈子的回忆册及编辑状态',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '回忆册主键',
  MODIFY COLUMN `owner_id` bigint NOT NULL COMMENT '所有者用户主键',
  MODIFY COLUMN `circle_id` bigint DEFAULT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `kind` varchar(16) NOT NULL COMMENT '回忆册类型：MONTHLY 月度、YEARLY 年度、TOPIC 主题',
  MODIFY COLUMN `title` varchar(100) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `description` varchar(2000) NOT NULL DEFAULT '' COMMENT '说明，按纯文本处理',
  MODIFY COLUMN `from_date` date DEFAULT NULL COMMENT '回忆册收录起始日期',
  MODIFY COLUMN `to_date` date DEFAULT NULL COMMENT '回忆册收录结束日期',
  MODIFY COLUMN `cover_media_id` varchar(36) DEFAULT NULL COMMENT '回忆册封面图片标识',
  MODIFY COLUMN `status` varchar(16) NOT NULL DEFAULT 'DRAFT' COMMENT '回忆册状态：DRAFT 草稿、SAVED 已保存、SHARED 已分享',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `created_at` timestamp NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` timestamp NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `memory_book_entry`
  COMMENT = '回忆册选入记录的文字快照与章节顺序',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '回忆册条目主键',
  MODIFY COLUMN `book_id` bigint NOT NULL COMMENT '所属回忆册主键',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `source_revision` bigint NOT NULL COMMENT '获选或授权时来源内容的修订号',
  MODIFY COLUMN `title` varchar(100) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `body` text NOT NULL COMMENT '正文，按纯文本处理',
  MODIFY COLUMN `chapter` varchar(100) NOT NULL DEFAULT '' COMMENT '回忆册章节名称',
  MODIFY COLUMN `media_ids` varchar(500) NOT NULL DEFAULT '[]' COMMENT '收录图片标识列表，JSON',
  MODIFY COLUMN `sort_order` int NOT NULL COMMENT '展示顺序';

ALTER TABLE `memory_book_invitation`
  COMMENT = '回忆册明确邀请的投稿者',
  MODIFY COLUMN `book_id` bigint NOT NULL COMMENT '所属回忆册主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `created_at` timestamp NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `memory_book_submission`
  COMMENT = '回忆册投稿及所有者的审阅结果',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '回忆册投稿主键',
  MODIFY COLUMN `book_id` bigint NOT NULL COMMENT '所属回忆册主键',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '内容作者用户主键',
  MODIFY COLUMN `source_revision` bigint NOT NULL COMMENT '获选或授权时来源内容的修订号',
  MODIFY COLUMN `status` varchar(16) NOT NULL DEFAULT 'PENDING' COMMENT '投稿状态：PENDING 待审、ACCEPTED 已采纳、REJECTED 已驳回、WITHDRAWN 已撤回',
  MODIFY COLUMN `entry_id` bigint DEFAULT NULL COMMENT '采纳投稿后生成的回忆册条目主键',
  MODIFY COLUMN `created_at` timestamp NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `memory_call`
  COMMENT = '圈内共同回忆征集与揭晓安排',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '回忆征集主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `organizer_id` bigint NOT NULL COMMENT '征集发起者用户主键',
  MODIFY COLUMN `title` varchar(100) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `prompt` varchar(2000) NOT NULL COMMENT '内容提示，按纯文本展示',
  MODIFY COLUMN `deadline` datetime(6) NOT NULL COMMENT '征集截止时间，UTC',
  MODIFY COLUMN `reveal_mode` varchar(20) NOT NULL COMMENT '征集可见模式：IMMEDIATE 即时可见、SEALED 揭晓前封存',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `closed_at` datetime(6) DEFAULT NULL COMMENT '征集关闭时间，UTC',
  MODIFY COLUMN `revealed_at` datetime(6) DEFAULT NULL COMMENT '实际揭晓时间，UTC',
  MODIFY COLUMN `result_post_id` bigint DEFAULT NULL COMMENT '征集整理发布后生成的共同回忆主键';

ALTER TABLE `memory_call_submission`
  COMMENT = '圈友提交的回忆征集内容及汇编选择',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '征集投稿主键',
  MODIFY COLUMN `call_id` bigint NOT NULL COMMENT '所属回忆征集主键',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '内容作者用户主键',
  MODIFY COLUMN `body` varchar(5000) NOT NULL COMMENT '正文，按纯文本处理',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC',
  MODIFY COLUMN `selected` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否已被组织者选入汇编',
  MODIFY COLUMN `contribution_id` bigint DEFAULT NULL COMMENT '关联共同补充主键';

ALTER TABLE `memory_game`
  COMMENT = '圈内猜照片与故事配对的回忆小游戏',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '回忆小游戏主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `kind` varchar(20) NOT NULL COMMENT '小游戏类型：PHOTO_GUESS 猜照片、STORY_MATCH 故事配对',
  MODIFY COLUMN `title` varchar(100) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `prompt` varchar(2000) NOT NULL COMMENT '内容提示，按纯文本展示',
  MODIFY COLUMN `reveal_at` datetime(6) NOT NULL COMMENT '计划揭晓时间，UTC',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC',
  MODIFY COLUMN `revealed_at` datetime(6) DEFAULT NULL COMMENT '实际揭晓时间，UTC';

ALTER TABLE `memory_game_item`
  COMMENT = '回忆小游戏题目、答案与来源内容',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '小游戏题目主键',
  MODIFY COLUMN `game_id` bigint NOT NULL COMMENT '所属回忆小游戏主键',
  MODIFY COLUMN `position` int NOT NULL COMMENT '排列位置',
  MODIFY COLUMN `source_post_id` bigint NOT NULL COMMENT '题目引用的来源记录主键',
  MODIFY COLUMN `media_id` varchar(36) DEFAULT NULL COMMENT '关联受权限保护的图片标识',
  MODIFY COLUMN `clue` varchar(500) NOT NULL COMMENT '展示给答题者的题目线索',
  MODIFY COLUMN `target` varchar(100) DEFAULT NULL COMMENT '题目待匹配的目标内容',
  MODIFY COLUMN `answer` varchar(500) NOT NULL COMMENT '题目正确答案',
  MODIFY COLUMN `story` varchar(2000) NOT NULL COMMENT '故事正文，按纯文本处理',
  MODIFY COLUMN `preview_percent` int NOT NULL DEFAULT '100' COMMENT '猜照片题目在揭晓前的预览比例';

ALTER TABLE `memory_game_submission`
  COMMENT = '回忆小游戏的个人答卷与得分',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '小游戏答卷主键',
  MODIFY COLUMN `game_id` bigint NOT NULL COMMENT '所属回忆小游戏主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `answers` text NOT NULL COMMENT '用户提交的答案集合，JSON',
  MODIFY COLUMN `score` int DEFAULT NULL COMMENT '答卷得分',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `memory_voice_daily_quota`
  COMMENT = '用户每日回忆语音上传累计，不随录音删除重置',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '内容作者用户主键',
  MODIFY COLUMN `quota_date` date NOT NULL COMMENT '语音上传配额统计日期，按北京时间日历',
  MODIFY COLUMN `uploads` int NOT NULL COMMENT '当日累计上传次数，不因删除内容而减少';

ALTER TABLE `memory_voice_memo`
  COMMENT = '共同回忆及补充的受权限保护语音内容',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '回忆语音主键',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `contribution_id` bigint DEFAULT NULL COMMENT '关联共同补充主键',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '内容作者用户主键',
  MODIFY COLUMN `target_key` varchar(48) NOT NULL COMMENT '语音目标去重标识，区分主记录与共同补充',
  MODIFY COLUMN `content_type` varchar(40) NOT NULL COMMENT '文件 MIME 类型',
  MODIFY COLUMN `file_size` bigint NOT NULL COMMENT '文件大小，字节',
  MODIFY COLUMN `audio_data` longblob NOT NULL COMMENT '语音文件字节，由内容权限控制读取',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `mood_journal`
  COMMENT = '用户私有的每日心情与生活片段',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '心情日记主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '私有心情日记所属用户主键',
  MODIFY COLUMN `entry_date` date NOT NULL COMMENT '心情日记日期，按北京时间日历',
  MODIFY COLUMN `mood` varchar(20) NOT NULL COMMENT '用户选择的心情标识',
  MODIFY COLUMN `reason` varchar(2000) NOT NULL COMMENT '原因说明',
  MODIFY COLUMN `activity` varchar(300) NOT NULL COMMENT '当天记录的活动片段',
  MODIFY COLUMN `song` varchar(200) NOT NULL COMMENT '当天记录的歌曲',
  MODIFY COLUMN `book` varchar(200) NOT NULL COMMENT '当天记录的书籍',
  MODIFY COLUMN `story_post_id` bigint DEFAULT NULL COMMENT '关联的一篇本人记录主键',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `mood_journal_share`
  COMMENT = '心情日记向指定圈子的逐项分享授权',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '心情分享授权主键',
  MODIFY COLUMN `journal_id` bigint NOT NULL COMMENT '关联私有心情日记主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '内容作者用户主键',
  MODIFY COLUMN `include_reason` tinyint(1) NOT NULL DEFAULT '0' COMMENT '分享时是否包含心情原因',
  MODIFY COLUMN `include_activity` tinyint(1) NOT NULL DEFAULT '0' COMMENT '分享时是否包含活动片段',
  MODIFY COLUMN `include_song` tinyint(1) NOT NULL DEFAULT '0' COMMENT '分享时是否包含歌曲',
  MODIFY COLUMN `include_book` tinyint(1) NOT NULL DEFAULT '0' COMMENT '分享时是否包含书籍',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `notification_delivery`
  COMMENT = '邮件通知已发送事件的幂等回执',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '邮件发送回执主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `event_key` varchar(100) NOT NULL COMMENT '通知事件去重标识',
  MODIFY COLUMN `sent_at` datetime(6) NOT NULL COMMENT '邮件成功发送时间，UTC';

ALTER TABLE `notification_entry`
  MODIFY COLUMN `target_type` varchar(20) DEFAULT NULL COMMENT '通知指向的记录、评论或共同补充类型';

ALTER TABLE `notification_preference`
  COMMENT = '用户通知类别、渠道、免打扰与邮件订阅偏好',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '通知设置所属用户主键',
  MODIFY COLUMN `comment_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否接收评论类别通知',
  MODIFY COLUMN `reply_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否接收回复类别通知',
  MODIFY COLUMN `mention_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否接收提及类别通知',
  MODIFY COLUMN `contribution_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否接收共同补充类别通知',
  MODIFY COLUMN `activity_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否接收活动类别通知',
  MODIFY COLUMN `anniversary_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否接收纪念日类别通知',
  MODIFY COLUMN `in_app_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否开启互动站内通知',
  MODIFY COLUMN `email_enabled` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否明确开启互动邮件订阅',
  MODIFY COLUMN `announcement_in_app` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否接收站点公告的站内提醒',
  MODIFY COLUMN `announcement_email` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否明确开启公告邮件订阅',
  MODIFY COLUMN `quiet_enabled` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否启用免打扰时间段',
  MODIFY COLUMN `quiet_start` varchar(5) NOT NULL DEFAULT '22:00' COMMENT '免打扰开始时刻，HH:mm',
  MODIFY COLUMN `quiet_end` varchar(5) NOT NULL DEFAULT '08:00' COMMENT '免打扰结束时刻，HH:mm',
  MODIFY COLUMN `time_zone` varchar(60) NOT NULL DEFAULT 'Asia/Shanghai' COMMENT '免打扰使用的 IANA 时区名称',
  MODIFY COLUMN `repeat_minutes` int NOT NULL DEFAULT '30' COMMENT '同类邮件通知最小重复间隔，分钟',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `subscribed_address` varchar(254) DEFAULT NULL COMMENT '用户明确订阅时绑定的已验证邮箱',
  MODIFY COLUMN `subscribed_at` datetime(6) DEFAULT NULL COMMENT '邮件订阅确认时间，UTC',
  MODIFY COLUMN `last_emailed_at` datetime(6) DEFAULT NULL COMMENT '最近成功发送邮件的时间，UTC',
  MODIFY COLUMN `last_email_attempt_at` datetime(6) DEFAULT NULL COMMENT '最近尝试发送邮件的时间，UTC',
  MODIFY COLUMN `subscribed_verified_at` datetime(6) DEFAULT NULL COMMENT '订阅时对应邮箱的验证时间，UTC',
  MODIFY COLUMN `response_subscribed_at` datetime(6) DEFAULT NULL COMMENT '互动类邮件单独订阅确认时间，UTC',
  MODIFY COLUMN `announcement_subscribed_at` datetime(6) DEFAULT NULL COMMENT '公告类邮件单独订阅确认时间，UTC';

ALTER TABLE `occasion_notice`
  COMMENT = '聚会活动与纪念日的站内通知',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '活动纪念日通知主键',
  MODIFY COLUMN `member_id` bigint NOT NULL COMMENT '关联当前圈子成员关系主键',
  MODIFY COLUMN `actor_id` bigint NOT NULL COMMENT '执行操作的用户主键',
  MODIFY COLUMN `activity_id` bigint DEFAULT NULL COMMENT '关联圈内活动主键',
  MODIFY COLUMN `anniversary_id` bigint DEFAULT NULL COMMENT '关联纪念日主键',
  MODIFY COLUMN `dedupe_key` varchar(190) NOT NULL COMMENT '通知去重键',
  MODIFY COLUMN `kind` varchar(32) NOT NULL COMMENT '活动通知类型，包括报名响应、变更、取消、活动提醒和纪念日提醒',
  MODIFY COLUMN `body` varchar(500) NOT NULL COMMENT '正文，按纯文本处理',
  MODIFY COLUMN `read_at` datetime(6) DEFAULT NULL COMMENT '本人阅读时间，UTC；为空表示未读',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `occasion_reminder`
  COMMENT = '圈子成员个人设置的活动与纪念日提醒',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '个人事项提醒主键',
  MODIFY COLUMN `member_id` bigint NOT NULL COMMENT '关联当前圈子成员关系主键',
  MODIFY COLUMN `activity_id` bigint DEFAULT NULL COMMENT '关联圈内活动主键',
  MODIFY COLUMN `anniversary_id` bigint DEFAULT NULL COMMENT '关联纪念日主键',
  MODIFY COLUMN `enabled` tinyint(1) NOT NULL COMMENT '是否启用',
  MODIFY COLUMN `minutes_before` int NOT NULL COMMENT '提前提醒的分钟数',
  MODIFY COLUMN `last_occurrence` varchar(80) DEFAULT NULL COMMENT '最近已处理的提醒发生标识，用于防止重复通知';

ALTER TABLE `personal_export_consent`
  COMMENT = '共同补充作者授予指定用户的版本级导出授权',
  MODIFY COLUMN `contribution_id` bigint NOT NULL COMMENT '关联共同补充主键',
  MODIFY COLUMN `grantee_id` bigint NOT NULL COMMENT '获准导出的用户主键',
  MODIFY COLUMN `source_revision` bigint NOT NULL COMMENT '获选或授权时来源内容的修订号',
  MODIFY COLUMN `granted_at` timestamp NOT NULL COMMENT '导出授权时间，UTC';

ALTER TABLE `personal_recent_search`
  COMMENT = '用户本人最近使用的搜索关键词',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '个人搜索记录主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `keyword` varchar(100) NOT NULL COMMENT '本人搜索关键词';

ALTER TABLE `photo_group_story`
  COMMENT = '照片背后的合影故事',
  MODIFY COLUMN `media_id` varchar(36) NOT NULL COMMENT '关联受权限保护的图片标识',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `contribution_id` bigint DEFAULT NULL COMMENT '关联共同补充主键',
  MODIFY COLUMN `story` varchar(2000) NOT NULL DEFAULT '' COMMENT '故事正文，按纯文本处理',
  MODIFY COLUMN `revision` bigint NOT NULL COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `photo_person_tag`
  COMMENT = '照片中的人物标记及圈友确认状态',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '照片人物标记主键',
  MODIFY COLUMN `media_id` varchar(36) NOT NULL COMMENT '关联受权限保护的图片标识',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `contribution_id` bigint DEFAULT NULL COMMENT '关联共同补充主键',
  MODIFY COLUMN `member_id` bigint DEFAULT NULL COMMENT '关联当前圈子成员关系主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `person_key` varchar(80) NOT NULL COMMENT '同一照片内人物去重标识',
  MODIFY COLUMN `name` varchar(60) NOT NULL DEFAULT '' COMMENT '名称',
  MODIFY COLUMN `position_x` int NOT NULL COMMENT '人物标记横坐标，范围 0 至 10000，对应照片宽度比例',
  MODIFY COLUMN `position_y` int NOT NULL COMMENT '人物标记纵坐标，范围 0 至 10000，对应照片高度比例',
  MODIFY COLUMN `state` varchar(12) NOT NULL COMMENT '人物标记状态：NAMED 自填称呼、PENDING 待本人确认、CONFIRMED 本人已确认',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `poll_ballot`
  COMMENT = '圈子当前成员的一份投票答卷',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '投票答卷主键',
  MODIFY COLUMN `poll_id` bigint NOT NULL COMMENT '所属圈内投票主键',
  MODIFY COLUMN `member_id` bigint NOT NULL COMMENT '关联当前圈子成员关系主键',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '1' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `poll_choice`
  COMMENT = '投票答卷中选中的选项',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '答卷选择关系主键',
  MODIFY COLUMN `ballot_id` bigint NOT NULL COMMENT '所属投票答卷主键',
  MODIFY COLUMN `option_id` bigint NOT NULL COMMENT '选中的投票选项主键';

ALTER TABLE `poll_option`
  COMMENT = '圈内投票的候选选项与顺序',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '投票选项主键',
  MODIFY COLUMN `poll_id` bigint NOT NULL COMMENT '所属圈内投票主键',
  MODIFY COLUMN `label` varchar(100) NOT NULL COMMENT '展示标签',
  MODIFY COLUMN `position` int NOT NULL COMMENT '排列位置';

ALTER TABLE `post`
  MODIFY COLUMN `pin_position` int DEFAULT NULL COMMENT '圈内记录置顶顺序，未置顶为空';

ALTER TABLE `post_draft`
  MODIFY COLUMN `mention_user_ids` varchar(1000) NOT NULL DEFAULT '[]' COMMENT '草稿中明确提及的用户标识列表，JSON';

ALTER TABLE `public_social_activity`
  COMMENT = '用户明确发布的公开社交活动',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '公开活动主键',
  MODIFY COLUMN `activity_key` varchar(36) NOT NULL COMMENT '公开活动的随机访问标识',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '内容作者用户主键',
  MODIFY COLUMN `title` varchar(80) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `description` varchar(2000) NOT NULL DEFAULT '' COMMENT '说明，按纯文本处理',
  MODIFY COLUMN `starts_at` datetime(6) NOT NULL COMMENT '开始时间，UTC',
  MODIFY COLUMN `ends_at` datetime(6) NOT NULL COMMENT '结束时间，UTC',
  MODIFY COLUMN `location` varchar(120) NOT NULL DEFAULT '' COMMENT '自愿填写的地点描述',
  MODIFY COLUMN `tags` varchar(160) NOT NULL DEFAULT '' COMMENT '用户自愿填写的标签',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `active` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否仍对外开放',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `record_deletion`
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '回收站删除来源主键',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `contribution_id` bigint DEFAULT NULL COMMENT '关联共同补充主键',
  MODIFY COLUMN `target_type` varchar(20) NOT NULL COMMENT '回收站目标类型：POST 主记录、CONTRIBUTION 共同补充',
  MODIFY COLUMN `target_id` bigint NOT NULL COMMENT '业务目标主键，含义由目标类型决定',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '内容作者用户主键',
  MODIFY COLUMN `deleted_by` bigint NOT NULL COMMENT '执行删除的用户主键',
  MODIFY COLUMN `reason` varchar(20) NOT NULL COMMENT '删除来源：AUTHOR 作者删除、MANAGER 管理员移除',
  MODIFY COLUMN `deleted_at` datetime(6) NOT NULL COMMENT '删除时间，UTC',
  MODIFY COLUMN `purge_after` datetime(6) NOT NULL COMMENT '允许永久清理的时间，UTC';

ALTER TABLE `record_file_cleanup`
  MODIFY COLUMN `storage_key` varchar(120) NOT NULL COMMENT '等待清理且无有效引用的私有图片存储标识',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `attempts` int NOT NULL DEFAULT '0' COMMENT '文件清理已尝试次数';

ALTER TABLE `record_revision`
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '文字历史版本主键',
  MODIFY COLUMN `post_id` bigint NOT NULL COMMENT '关联主记录主键',
  MODIFY COLUMN `contribution_id` bigint DEFAULT NULL COMMENT '关联共同补充主键',
  MODIFY COLUMN `target_type` varchar(20) NOT NULL COMMENT '文字版本来源类型：POST 主记录、CONTRIBUTION 共同补充',
  MODIFY COLUMN `target_id` bigint NOT NULL COMMENT '业务目标主键，含义由目标类型决定',
  MODIFY COLUMN `author_id` bigint NOT NULL COMMENT '内容作者用户主键',
  MODIFY COLUMN `revision` bigint NOT NULL COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `title` varchar(100) NOT NULL DEFAULT '' COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `body` text NOT NULL COMMENT '正文，按纯文本处理',
  MODIFY COLUMN `occurred_on` date DEFAULT NULL COMMENT '事情实际发生日期',
  MODIFY COLUMN `time_label` varchar(50) NOT NULL DEFAULT '' COMMENT '模糊的事情发生时间描述',
  MODIFY COLUMN `location` varchar(80) NOT NULL DEFAULT '' COMMENT '自愿填写的地点描述',
  MODIFY COLUMN `link_url` varchar(2000) NOT NULL DEFAULT '' COMMENT '外部 HTTP 或 HTTPS 链接',
  MODIFY COLUMN `changed_at` datetime(6) NOT NULL COMMENT '文字版本变更时间，UTC',
  MODIFY COLUMN `change_kind` varchar(20) NOT NULL COMMENT '文字版本变更类型',
  MODIFY COLUMN `restored_from_id` bigint DEFAULT NULL COMMENT '恢复操作所依据的历史版本主键';

ALTER TABLE `shared_item`
  COMMENT = '圈内共享物品与当前保管人',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '共享物品主键',
  MODIFY COLUMN `circle_id` bigint NOT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `owner_id` bigint NOT NULL COMMENT '所有者用户主键',
  MODIFY COLUMN `custodian_id` bigint NOT NULL COMMENT '当前物品保管人用户主键',
  MODIFY COLUMN `name` varchar(80) NOT NULL COMMENT '名称',
  MODIFY COLUMN `description` varchar(2000) NOT NULL COMMENT '说明，按纯文本处理',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否已逻辑删除',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `shared_item_handover`
  COMMENT = '共享物品借出、归还及延期的交接留痕',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '物品交接主键',
  MODIFY COLUMN `loan_id` bigint NOT NULL COMMENT '所属借用记录主键',
  MODIFY COLUMN `actor_id` bigint NOT NULL COMMENT '执行操作的用户主键',
  MODIFY COLUMN `kind` varchar(20) NOT NULL COMMENT '交接类型：OUT 借出、RETURN 归还、EXTEND 延期',
  MODIFY COLUMN `note` varchar(1000) NOT NULL COMMENT '补充说明，按纯文本处理',
  MODIFY COLUMN `previous_due_on` date DEFAULT NULL COMMENT '延期前的约定归还日期',
  MODIFY COLUMN `due_on` date DEFAULT NULL COMMENT '约定归还日期，按北京时间日历',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `shared_item_loan`
  COMMENT = '共享物品的借用申请、期限与状态',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '物品借用主键',
  MODIFY COLUMN `item_id` bigint NOT NULL COMMENT '所属共享物品主键',
  MODIFY COLUMN `borrower_id` bigint NOT NULL COMMENT '借用者用户主键',
  MODIFY COLUMN `starts_on` date NOT NULL COMMENT '借用开始日期，按北京时间日历',
  MODIFY COLUMN `due_on` date NOT NULL COMMENT '约定归还日期，按北京时间日历',
  MODIFY COLUMN `note` varchar(1000) NOT NULL COMMENT '补充说明，按纯文本处理',
  MODIFY COLUMN `status` varchar(20) NOT NULL COMMENT '借用状态：PENDING 待审、APPROVED 同意、REJECTED 拒绝、CANCELLED 取消、BORROWED 借出、RETURNED 归还',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `shared_item_notice`
  COMMENT = '共享物品借还与到期的站内提醒',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '物品提醒主键',
  MODIFY COLUMN `loan_id` bigint NOT NULL COMMENT '所属借用记录主键',
  MODIFY COLUMN `recipient_id` bigint NOT NULL COMMENT '通知接收者用户主键',
  MODIFY COLUMN `kind` varchar(20) NOT NULL COMMENT '借还提醒类型，包括申请、审批、取消、借出、归还、延期和到期',
  MODIFY COLUMN `event_key` varchar(100) NOT NULL COMMENT '通知事件去重标识',
  MODIFY COLUMN `due_on` date DEFAULT NULL COMMENT '约定归还日期，按北京时间日历',
  MODIFY COLUMN `read_at` datetime(6) DEFAULT NULL COMMENT '本人阅读时间，UTC；为空表示未读',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `shared_item_photo`
  COMMENT = '共享物品及交接记录的私有照片',
  MODIFY COLUMN `id` varchar(36) NOT NULL COMMENT '物品照片主键',
  MODIFY COLUMN `item_id` bigint NOT NULL COMMENT '所属共享物品主键',
  MODIFY COLUMN `handover_id` bigint DEFAULT NULL COMMENT '关联交接记录主键，物品展示照片为空',
  MODIFY COLUMN `uploader_id` bigint NOT NULL COMMENT '上传者用户主键',
  MODIFY COLUMN `storage_key` varchar(44) NOT NULL COMMENT '私有文件存储标识，不直接暴露真实路径',
  MODIFY COLUMN `content_type` varchar(30) NOT NULL COMMENT '文件 MIME 类型',
  MODIFY COLUMN `file_size` bigint NOT NULL COMMENT '文件大小，字节',
  MODIFY COLUMN `width` int NOT NULL COMMENT '图片宽度，像素',
  MODIFY COLUMN `height` int NOT NULL COMMENT '图片高度，像素',
  MODIFY COLUMN `sort_index` int NOT NULL COMMENT '照片展示顺序',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `site_announcement`
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '站点公告主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `updated_by` bigint NOT NULL COMMENT '最近更新者用户主键',
  MODIFY COLUMN `title` varchar(100) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `summary` varchar(240) NOT NULL DEFAULT '' COMMENT '公告摘要，纯文本',
  MODIFY COLUMN `body` text NOT NULL COMMENT '正文，按纯文本处理',
  MODIFY COLUMN `kind` varchar(20) NOT NULL COMMENT '公告类型：UPDATE 功能更新、NOTICE 站点通知',
  MODIFY COLUMN `status` varchar(20) NOT NULL DEFAULT 'DRAFT' COMMENT '公告状态：DRAFT 草稿、PUBLISHED 已发布、WITHDRAWN 已撤回',
  MODIFY COLUMN `occurred_on` date NOT NULL COMMENT '事情实际发生日期',
  MODIFY COLUMN `published_at` datetime(6) DEFAULT NULL COMMENT '实际发布时间，UTC',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `historical` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否为历史补录公告',
  MODIFY COLUMN `source_key` varchar(100) DEFAULT NULL COMMENT '历史公告来源去重标识',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `site_feedback`
  COMMENT = '用户向站点提交的问题反馈',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '问题反馈主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `category` varchar(32) NOT NULL COMMENT '反馈分类：DISPLAY_ISSUE 显示问题、OPERATION_FAILURE 操作失败、FEATURE_SUGGESTION 功能建议',
  MODIFY COLUMN `description` varchar(4000) NOT NULL COMMENT '说明，按纯文本处理',
  MODIFY COLUMN `page_path` varchar(240) NOT NULL DEFAULT '' COMMENT '反馈发生的站内页面路径',
  MODIFY COLUMN `screenshot_bytes` mediumblob COMMENT '用户主动提交并经处理的反馈截图字节',
  MODIFY COLUMN `status` varchar(16) NOT NULL DEFAULT 'PENDING' COMMENT '反馈状态：PENDING 待处理、PROCESSING 处理中、RESOLVED 已解决',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `updated_at` datetime(6) NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `site_feedback_message`
  COMMENT = '问题反馈中的用户补充与管理员回复',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '反馈留言主键',
  MODIFY COLUMN `feedback_id` bigint NOT NULL COMMENT '所属问题反馈主键',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '关联用户主键',
  MODIFY COLUMN `author_role` varchar(12) NOT NULL COMMENT '留言者身份：USER 用户、ADMIN 管理员',
  MODIFY COLUMN `body` varchar(4000) NOT NULL COMMENT '正文，按纯文本处理',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `site_operations_backup`
  COMMENT = '站点数据库与私有文件的成对备份任务',
  MODIFY COLUMN `id` varchar(36) NOT NULL COMMENT '备份任务主键',
  MODIFY COLUMN `actor_id` bigint NOT NULL COMMENT '执行操作的用户主键',
  MODIFY COLUMN `status` varchar(20) NOT NULL COMMENT '备份状态：QUEUED 排队、RUNNING 运行、SUCCEEDED 成功、FAILED 失败、VERIFYING 校验中、EXPIRED 到期',
  MODIFY COLUMN `verification` varchar(20) NOT NULL DEFAULT 'PENDING' COMMENT '备份完整性验证状态',
  MODIFY COLUMN `bytes` bigint NOT NULL DEFAULT '0' COMMENT '备份文件总大小，字节',
  MODIFY COLUMN `table_count` int NOT NULL DEFAULT '0' COMMENT '纳入任务的业务表数量',
  MODIFY COLUMN `row_count` bigint NOT NULL DEFAULT '0' COMMENT '业务数据总行数',
  MODIFY COLUMN `file_count` bigint NOT NULL DEFAULT '0' COMMENT '私有文件数量',
  MODIFY COLUMN `created_at` timestamp NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `completed_at` timestamp NULL DEFAULT NULL COMMENT '完成时间，UTC',
  MODIFY COLUMN `expires_at` timestamp NOT NULL COMMENT '到期时间，UTC',
  MODIFY COLUMN `verified_at` timestamp NULL DEFAULT NULL COMMENT '备份最近校验时间，UTC',
  MODIFY COLUMN `result` varchar(500) NOT NULL DEFAULT '' COMMENT '任务执行结果摘要，不记录敏感凭据';

ALTER TABLE `site_operations_drill`
  COMMENT = '站点备份的隔离恢复演练记录',
  MODIFY COLUMN `id` varchar(36) NOT NULL COMMENT '恢复演练主键',
  MODIFY COLUMN `backup_id` varchar(36) NOT NULL COMMENT '关联备份任务标识',
  MODIFY COLUMN `actor_id` bigint NOT NULL COMMENT '执行操作的用户主键',
  MODIFY COLUMN `status` varchar(20) NOT NULL COMMENT '演练状态：QUEUED 排队、RUNNING 运行、SUCCEEDED 成功、FAILED 失败、EXPIRED 到期',
  MODIFY COLUMN `created_at` timestamp NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `completed_at` timestamp NULL DEFAULT NULL COMMENT '完成时间，UTC',
  MODIFY COLUMN `expires_at` timestamp NOT NULL COMMENT '到期时间，UTC',
  MODIFY COLUMN `table_count` int NOT NULL DEFAULT '0' COMMENT '纳入任务的业务表数量',
  MODIFY COLUMN `row_count` bigint NOT NULL DEFAULT '0' COMMENT '业务数据总行数',
  MODIFY COLUMN `file_count` bigint NOT NULL DEFAULT '0' COMMENT '私有文件数量',
  MODIFY COLUMN `result` varchar(500) NOT NULL DEFAULT '' COMMENT '任务执行结果摘要，不记录敏感凭据';

ALTER TABLE `site_operations_fault`
  COMMENT = '经过脱敏的站点运行故障记录',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '运行故障主键',
  MODIFY COLUMN `category` varchar(16) NOT NULL COMMENT '故障分类：API 接口、UPLOAD 上传、MAIL 邮件',
  MODIFY COLUMN `code` varchar(48) NOT NULL COMMENT '脱敏后的故障代码',
  MODIFY COLUMN `route` varchar(180) NOT NULL DEFAULT '' COMMENT '脱敏后的站内请求路径',
  MODIFY COLUMN `request_id` varchar(64) NOT NULL DEFAULT '' COMMENT '关联请求追踪标识，不保存请求正文和凭据',
  MODIFY COLUMN `created_at` timestamp NOT NULL COMMENT '创建时间，UTC';

ALTER TABLE `site_operations_settings`
  COMMENT = '站点维护状态与备份保留配置',
  MODIFY COLUMN `id` int NOT NULL COMMENT '站点运维设置单例主键',
  MODIFY COLUMN `enabled` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否启用站点维护限制',
  MODIFY COLUMN `mode` varchar(24) NOT NULL DEFAULT 'READ_ONLY' COMMENT '维护模式：READ_ONLY 只读、PAUSE_UPLOADS 暂停上传、UNAVAILABLE 暂不可用',
  MODIFY COLUMN `message` varchar(500) NOT NULL COMMENT '展示给用户的维护提示，纯文本',
  MODIFY COLUMN `retention_days` int NOT NULL DEFAULT '30' COMMENT '备份保留天数',
  MODIFY COLUMN `revision` bigint NOT NULL DEFAULT '0' COMMENT '乐观锁修订号，用于防止并发覆盖',
  MODIFY COLUMN `updated_at` timestamp NOT NULL COMMENT '最近更新时间，UTC';

ALTER TABLE `social_identity`
  COMMENT = '公开社交作者的随机身份标识',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '公开身份所属用户主键',
  MODIFY COLUMN `author_key` varchar(36) NOT NULL COMMENT '公开作者随机标识，不直接暴露内部用户主键';

ALTER TABLE `social_preference`
  COMMENT = '用户的私信接收范围与公开兴趣设置',
  MODIFY COLUMN `user_id` bigint NOT NULL COMMENT '社交偏好所属用户主键',
  MODIFY COLUMN `receive_mode` varchar(12) NOT NULL DEFAULT 'REQUESTS' COMMENT '私信接收范围：REQUESTS 消息请求、CIRCLE 共同圈友、NOBODY 不接收',
  MODIFY COLUMN `interests` varchar(160) NOT NULL DEFAULT '' COMMENT '用户自愿填写的兴趣';

ALTER TABLE `time_capsule`
  COMMENT = '个人、赠友与多人封存的时间胶囊',
  MODIFY COLUMN `id` bigint NOT NULL AUTO_INCREMENT COMMENT '时间胶囊主键',
  MODIFY COLUMN `creator_id` bigint NOT NULL COMMENT '创建者用户主键',
  MODIFY COLUMN `circle_id` bigint DEFAULT NULL COMMENT '所属圈子主键',
  MODIFY COLUMN `mode` varchar(16) NOT NULL COMMENT '胶囊类型：SELF 个人、FRIENDS 赠友、GROUP 多人共同封存',
  MODIFY COLUMN `title` varchar(80) NOT NULL COMMENT '标题，按纯文本处理',
  MODIFY COLUMN `opens_on` date NOT NULL COMMENT '胶囊开启日期，按北京时间日历',
  MODIFY COLUMN `opens_at` datetime(6) NOT NULL COMMENT '按北京时间开启日折算的 UTC 开启时间',
  MODIFY COLUMN `created_at` datetime(6) NOT NULL COMMENT '创建时间，UTC',
  MODIFY COLUMN `notified_at` datetime(6) DEFAULT NULL COMMENT '胶囊到期提醒已处理时间，UTC',
  MODIFY COLUMN `request_key` varchar(36) NOT NULL COMMENT '客户端提供的幂等请求标识',
  MODIFY COLUMN `request_hash` varchar(64) NOT NULL COMMENT '幂等请求内容散列，用于拒绝同键不同内容';

