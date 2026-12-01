ALTER TABLE admin_audit ADD COLUMN operations_target VARCHAR(36) NULL;
CREATE TABLE site_operations_settings (
 id INT PRIMARY KEY, enabled BOOLEAN NOT NULL DEFAULT FALSE,
 mode VARCHAR(24) NOT NULL DEFAULT 'READ_ONLY', message VARCHAR(500) NOT NULL,
 retention_days INT NOT NULL DEFAULT 30, revision BIGINT NOT NULL DEFAULT 0,
 updated_at TIMESTAMP NOT NULL,
 CONSTRAINT ck_ops_mode CHECK (mode IN ('READ_ONLY','PAUSE_UPLOADS','UNAVAILABLE')),
 CONSTRAINT ck_ops_retention CHECK (retention_days BETWEEN 1 AND 365)
);
INSERT INTO site_operations_settings(id,message,updated_at) VALUES(1,'网站正在维护，请稍后再试。',CURRENT_TIMESTAMP);
CREATE TABLE site_operations_backup (
 id VARCHAR(36) PRIMARY KEY, actor_id BIGINT NOT NULL, status VARCHAR(20) NOT NULL,
 verification VARCHAR(20) NOT NULL DEFAULT 'PENDING', bytes BIGINT NOT NULL DEFAULT 0,
 table_count INT NOT NULL DEFAULT 0, row_count BIGINT NOT NULL DEFAULT 0, file_count BIGINT NOT NULL DEFAULT 0,
 created_at TIMESTAMP NOT NULL, completed_at TIMESTAMP NULL, expires_at TIMESTAMP NOT NULL,
 verified_at TIMESTAMP NULL, result VARCHAR(500) NOT NULL DEFAULT '',
 CONSTRAINT fk_ops_backup_actor FOREIGN KEY(actor_id) REFERENCES app_user(id)
);
CREATE INDEX ix_ops_backup_created ON site_operations_backup(created_at,id);
CREATE TABLE site_operations_drill (
 id VARCHAR(36) PRIMARY KEY, backup_id VARCHAR(36) NOT NULL, actor_id BIGINT NOT NULL,
 status VARCHAR(20) NOT NULL, created_at TIMESTAMP NOT NULL, completed_at TIMESTAMP NULL,
 expires_at TIMESTAMP NOT NULL, table_count INT NOT NULL DEFAULT 0, row_count BIGINT NOT NULL DEFAULT 0,
 file_count BIGINT NOT NULL DEFAULT 0, result VARCHAR(500) NOT NULL DEFAULT '',
 CONSTRAINT fk_ops_drill_backup FOREIGN KEY(backup_id) REFERENCES site_operations_backup(id),
 CONSTRAINT fk_ops_drill_actor FOREIGN KEY(actor_id) REFERENCES app_user(id)
);
CREATE INDEX ix_ops_drill_created ON site_operations_drill(created_at,id);
CREATE TABLE site_operations_fault (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, category VARCHAR(16) NOT NULL, code VARCHAR(48) NOT NULL,
 route VARCHAR(180) NOT NULL DEFAULT '', request_id VARCHAR(64) NOT NULL DEFAULT '',
 created_at TIMESTAMP NOT NULL,
 CONSTRAINT ck_ops_fault_category CHECK(category IN ('API','UPLOAD','MAIL'))
);
CREATE INDEX ix_ops_fault_created ON site_operations_fault(created_at,category,id);
