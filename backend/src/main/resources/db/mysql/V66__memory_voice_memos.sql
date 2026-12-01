CREATE TABLE memory_voice_memo (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  post_id BIGINT NOT NULL,
  contribution_id BIGINT NULL,
  author_id BIGINT NOT NULL,
  target_key VARCHAR(48) NOT NULL UNIQUE,
  content_type VARCHAR(40) NOT NULL,
  file_size BIGINT NOT NULL,
  audio_data LONGBLOB NOT NULL,
  created_at DATETIME(6) NOT NULL,
  CONSTRAINT fk_voice_memo_post FOREIGN KEY (post_id) REFERENCES post(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_memo_contribution FOREIGN KEY (contribution_id) REFERENCES contribution(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_memo_author FOREIGN KEY (author_id) REFERENCES app_user(id),
  CONSTRAINT ck_voice_memo_size CHECK (file_size BETWEEN 1 AND 5242880),
  CONSTRAINT ck_voice_memo_target CHECK (contribution_id IS NULL OR contribution_id > 0)
);
CREATE INDEX ix_voice_memo_post ON memory_voice_memo(post_id, created_at, id);
CREATE INDEX ix_voice_memo_author ON memory_voice_memo(author_id, created_at);

CREATE TABLE memory_voice_daily_quota (
  author_id BIGINT NOT NULL,
  quota_date DATE NOT NULL,
  uploads INT NOT NULL,
  PRIMARY KEY (author_id, quota_date),
  CONSTRAINT fk_voice_quota_author FOREIGN KEY (author_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT ck_voice_quota_uploads CHECK (uploads BETWEEN 1 AND 10)
);
