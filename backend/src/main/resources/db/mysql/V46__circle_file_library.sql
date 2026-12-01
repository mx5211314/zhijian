-- 圈内文件与不可覆盖的历史版本；关联保留编号，读取时重新鉴权。
CREATE TABLE circle_file (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, circle_id BIGINT NOT NULL, creator_id BIGINT NOT NULL,
 title VARCHAR(120) NOT NULL, category VARCHAR(16) NOT NULL, description VARCHAR(2000) NOT NULL DEFAULT '',
 post_id BIGINT NULL, activity_id BIGINT NULL, current_version INT NOT NULL DEFAULT 1,
 revision BIGINT NOT NULL DEFAULT 0, deleted BOOLEAN NOT NULL DEFAULT FALSE,
 request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL,
 created_at DATETIME(6) NOT NULL, updated_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_cfile_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
 CONSTRAINT fk_cfile_creator FOREIGN KEY(creator_id) REFERENCES app_user(id),
 CONSTRAINT uq_cfile_request UNIQUE(circle_id,creator_id,request_key),
 CONSTRAINT ck_cfile_category CHECK(category IN ('ITINERARY','GUIDE','RECEIPT','REFERENCE')),
 CONSTRAINT ck_cfile_version CHECK(current_version BETWEEN 1 AND 50)
);
CREATE INDEX ix_cfile_list ON circle_file(circle_id,deleted,category,id);
CREATE INDEX ix_cfile_post ON circle_file(circle_id,post_id,deleted,id);
CREATE INDEX ix_cfile_activity ON circle_file(circle_id,activity_id,deleted,id);
CREATE TABLE circle_file_version (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, file_id BIGINT NOT NULL, version_number INT NOT NULL,
 uploader_id BIGINT NOT NULL, original_filename VARCHAR(180) NOT NULL, storage_key VARCHAR(80) NOT NULL,
 content_type VARCHAR(120) NOT NULL, file_size BIGINT NOT NULL, sha256 VARCHAR(64) NOT NULL,
 note VARCHAR(1000) NOT NULL DEFAULT '', request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL,
 created_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_cfversion_file FOREIGN KEY(file_id) REFERENCES circle_file(id),
 CONSTRAINT fk_cfversion_uploader FOREIGN KEY(uploader_id) REFERENCES app_user(id),
 CONSTRAINT uq_cfversion_number UNIQUE(file_id,version_number),
 CONSTRAINT uq_cfversion_request UNIQUE(file_id,uploader_id,request_key),
 CONSTRAINT uq_cfversion_key UNIQUE(storage_key),
 CONSTRAINT ck_cfversion_size CHECK(file_size BETWEEN 1 AND 8388608),
 CONSTRAINT ck_cfversion_number CHECK(version_number BETWEEN 1 AND 50)
);
