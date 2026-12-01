CREATE TABLE account_preservation (
 user_id BIGINT PRIMARY KEY COMMENT '账号主键',
 state VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE 正常 PAUSED 暂停 DELETION_PENDING 等待删除 DELETED 已注销',
 last_active_at TIMESTAMP(6) NOT NULL COMMENT '最近认证活动 UTC',
 reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE COMMENT '是否启用长期未登录提醒',
 reminder_days INT NOT NULL DEFAULT 180 COMMENT '长期未登录提醒间隔天数',
 email_reminders BOOLEAN NOT NULL DEFAULT FALSE COMMENT '是否向本人已验证邮箱投递通用提醒',
 notify_contacts BOOLEAN NOT NULL DEFAULT FALSE COMMENT '是否通知已接受的可信联系人',
 retention_days INT NOT NULL DEFAULT 0 COMMENT '本人记录自动删除周期 0 关闭',
 retention_enabled_at TIMESTAMP(6) NULL COMMENT '自动删除最早执行时间 UTC',
 last_reminded_at TIMESTAMP(6) NULL COMMENT '最近一次长期未登录提醒 UTC',
 paused_at TIMESTAMP(6) NULL COMMENT '暂时停用时间 UTC',
 deletion_requested_at TIMESTAMP(6) NULL COMMENT '永久删除申请时间 UTC',
 delete_after TIMESTAMP(6) NULL COMMENT '最早执行永久删除时间 UTC',
 deleted_at TIMESTAMP(6) NULL COMMENT '清理成功时间 UTC',
 revision BIGINT NOT NULL DEFAULT 0 COMMENT '设置和状态版本',
 CONSTRAINT fk_preservation_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
 CONSTRAINT ck_preservation_state CHECK(state IN ('ACTIVE','PAUSED','DELETION_PENDING','DELETED')),
 CONSTRAINT ck_preservation_reminder CHECK(reminder_days IN (90,180,365)),
 CONSTRAINT ck_preservation_retention CHECK(retention_days IN (0,365,1095,1825))
);
CREATE INDEX ix_preservation_idle ON account_preservation(state,last_active_at,user_id);
INSERT INTO account_preservation(user_id,last_active_at) SELECT u.id,COALESCE((SELECT MAX(d.last_active_at) FROM account_login_device d WHERE d.user_id=u.id),u.created_at) FROM app_user u;
CREATE TABLE preserved_record (
 post_id BIGINT PRIMARY KEY COMMENT '长期保存记录',
 user_id BIGINT NOT NULL COMMENT '记录原作者',
 created_at TIMESTAMP(6) NOT NULL COMMENT '标记时间 UTC',
 CONSTRAINT fk_preserved_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
 CONSTRAINT fk_preserved_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE INDEX ix_preserved_user ON preserved_record(user_id,post_id);
CREATE TABLE trusted_memory_contact (
 id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '联系人关系主键',
 owner_id BIGINT NOT NULL COMMENT '指定联系人的账号',
 contact_id BIGINT NOT NULL COMMENT '联系人账号',
 status VARCHAR(12) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING 待接受 ACCEPTED 已接受',
 created_at TIMESTAMP(6) NOT NULL COMMENT '设置时间 UTC',
 accepted_at TIMESTAMP(6) NULL COMMENT '接受时间 UTC',
 CONSTRAINT fk_trusted_memory_owner FOREIGN KEY(owner_id) REFERENCES app_user(id) ON DELETE CASCADE,
 CONSTRAINT fk_trusted_memory_contact FOREIGN KEY(contact_id) REFERENCES app_user(id) ON DELETE CASCADE,
 CONSTRAINT uq_trusted_memory UNIQUE(owner_id,contact_id),
 CONSTRAINT ck_trusted_memory_distinct CHECK(owner_id<>contact_id),
 CONSTRAINT ck_trusted_memory_status CHECK(status IN ('PENDING','ACCEPTED'))
);
CREATE INDEX ix_trusted_memory_incoming ON trusted_memory_contact(contact_id,id);
CREATE TABLE preservation_notice (
 id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '通用保存提醒主键',
 user_id BIGINT NOT NULL COMMENT '提醒接收人',
 event_key VARCHAR(100) NOT NULL COMMENT '接收人内的幂等事件键',
 kind VARCHAR(30) NOT NULL COMMENT '通用提醒类型',
 body VARCHAR(500) NOT NULL COMMENT '不含私密内容的提醒',
 created_at TIMESTAMP(6) NOT NULL COMMENT '创建时间 UTC',
 read_at TIMESTAMP(6) NULL COMMENT '本人已读时间 UTC',
 CONSTRAINT fk_preservation_notice_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
 CONSTRAINT uq_preservation_notice UNIQUE(user_id,event_key)
);
CREATE INDEX ix_preservation_notice_user ON preservation_notice(user_id,id);
CREATE TABLE preservation_export_receipt (
 id VARCHAR(36) PRIMARY KEY COMMENT '一次使用导出回执',
 user_id BIGINT NOT NULL COMMENT '导出账号',
 fingerprint VARCHAR(64) NOT NULL COMMENT '已导出资料清单 SHA256',
 created_at TIMESTAMP(6) NOT NULL COMMENT '生成时间 UTC',
 used_at TIMESTAMP(6) NULL COMMENT '删除申请消费时间 UTC',
 CONSTRAINT fk_preservation_export_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE TABLE preservation_file_cleanup (
 storage_kind VARCHAR(12) NOT NULL COMMENT 'IMAGE 或 LIBRARY',
 storage_key VARCHAR(120) NOT NULL COMMENT '待清理文件标识',
 created_at TIMESTAMP(6) NOT NULL COMMENT '清理任务生成时间 UTC',
 attempts INT NOT NULL DEFAULT 0 COMMENT '失败重试次数',
 PRIMARY KEY(storage_kind,storage_key)
);
