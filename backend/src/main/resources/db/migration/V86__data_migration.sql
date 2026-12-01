-- 批量导入任务、可续传条目及逐条发布回执；不修改历史迁移。
CREATE TABLE data_migration_job (
 id VARCHAR(36) PRIMARY KEY, owner_id BIGINT NOT NULL, circle_id BIGINT, request_key VARCHAR(36) NOT NULL,
 request_hash VARCHAR(64) NOT NULL, before_records BIGINT NOT NULL, before_photos BIGINT NOT NULL, created_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_migration_owner FOREIGN KEY(owner_id) REFERENCES app_user(id),
 CONSTRAINT fk_migration_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE,
 CONSTRAINT uq_migration_request UNIQUE(owner_id,request_key)
);
CREATE INDEX ix_migration_owner ON data_migration_job(owner_id,created_at,id);
CREATE TABLE data_migration_item (
 id VARCHAR(36) NOT NULL, job_id VARCHAR(36) NOT NULL, item_order INT NOT NULL, kind VARCHAR(8) NOT NULL,
 filename VARCHAR(255) NOT NULL, fingerprint VARCHAR(64) NOT NULL, occurred_on DATE, title VARCHAR(100) NOT NULL,
 body TEXT NOT NULL, group_key VARCHAR(64) NOT NULL, status VARCHAR(16) NOT NULL, media_id VARCHAR(36), post_id BIGINT,
 PRIMARY KEY(job_id,id),
 CONSTRAINT fk_migration_item_job FOREIGN KEY(job_id) REFERENCES data_migration_job(id) ON DELETE CASCADE
);
CREATE INDEX ix_migration_fingerprint ON data_migration_item(fingerprint,kind,status);
