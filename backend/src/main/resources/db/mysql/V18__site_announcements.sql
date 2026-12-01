CREATE TABLE site_announcement (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    creator_id BIGINT NOT NULL,
    updated_by BIGINT NOT NULL,
    title VARCHAR(100) NOT NULL,
    summary VARCHAR(240) NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    kind VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    occurred_on DATE NOT NULL,
    published_at DATETIME(6) NULL,
    revision BIGINT NOT NULL DEFAULT 0,
    historical BOOLEAN NOT NULL DEFAULT FALSE,
    source_key VARCHAR(100) NULL,
    request_key VARCHAR(36) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    CONSTRAINT fk_announcement_creator FOREIGN KEY(creator_id) REFERENCES app_user(id),
    CONSTRAINT fk_announcement_editor FOREIGN KEY(updated_by) REFERENCES app_user(id),
    CONSTRAINT ux_announcement_source UNIQUE(source_key),
    CONSTRAINT ux_announcement_request UNIQUE(creator_id, request_key),
    CONSTRAINT ck_announcement_kind CHECK(kind IN ('UPDATE', 'NOTICE')),
    CONSTRAINT ck_announcement_status CHECK(status IN ('DRAFT', 'PUBLISHED', 'WITHDRAWN')),
    CONSTRAINT ck_announcement_revision CHECK(revision >= 0)
) COMMENT='站点纯文本公告与功能时间线，不包含圈子隐私，历史补录与实际发布分开';
CREATE INDEX ix_announcement_timeline ON site_announcement(status, occurred_on, id);
CREATE TABLE announcement_read (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    announcement_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    read_revision BIGINT NOT NULL,
    read_at DATETIME(6) NOT NULL,
    CONSTRAINT fk_announcement_read_entry FOREIGN KEY(announcement_id) REFERENCES site_announcement(id) ON DELETE CASCADE,
    CONSTRAINT fk_announcement_read_user FOREIGN KEY(user_id) REFERENCES app_user(id),
    CONSTRAINT ux_announcement_read_user UNIQUE(announcement_id, user_id)
) COMMENT='按本人和公告内容版本保存已读，更新后重新提醒';
CREATE INDEX ix_announcement_read_user ON announcement_read(user_id, announcement_id, read_revision);
CREATE TABLE admin_audit (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    actor_id BIGINT NOT NULL,
    announcement_id BIGINT NULL,
    action VARCHAR(40) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    CONSTRAINT fk_admin_audit_actor FOREIGN KEY(actor_id) REFERENCES app_user(id),
    CONSTRAINT fk_admin_audit_announcement FOREIGN KEY(announcement_id) REFERENCES site_announcement(id) ON DELETE SET NULL
) COMMENT='管理操作轨迹，不记录密码、SMTP授权码或公告正文';
CREATE INDEX ix_admin_audit_actor ON admin_audit(actor_id, id);
