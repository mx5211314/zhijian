ALTER TABLE post ADD COLUMN deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE contribution ADD COLUMN deleted BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE record_deletion (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  post_id BIGINT NOT NULL,
  contribution_id BIGINT NULL,
  target_type VARCHAR(20) NOT NULL,
  target_id BIGINT NOT NULL,
  author_id BIGINT NOT NULL,
  deleted_by BIGINT NOT NULL,
  reason VARCHAR(20) NOT NULL,
  deleted_at TIMESTAMP(6) NOT NULL,
  purge_after TIMESTAMP(6) NOT NULL,
  CONSTRAINT uq_record_deletion UNIQUE(target_type, target_id),
  CONSTRAINT fk_deletion_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
  CONSTRAINT fk_deletion_contribution FOREIGN KEY(contribution_id) REFERENCES contribution(id) ON DELETE CASCADE,
  CONSTRAINT ck_deletion_reason CHECK(reason IN ('AUTHOR', 'MANAGER')),
  CONSTRAINT ck_deletion_target CHECK((target_type = 'POST' AND contribution_id IS NULL AND target_id = post_id) OR (target_type = 'CONTRIBUTION' AND contribution_id IS NOT NULL AND target_id = contribution_id))
);
CREATE INDEX ix_deletion_author ON record_deletion(author_id, id);
CREATE INDEX ix_deletion_expiry ON record_deletion(purge_after, post_id);

CREATE TABLE record_revision (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  post_id BIGINT NOT NULL,
  contribution_id BIGINT NULL,
  target_type VARCHAR(20) NOT NULL,
  target_id BIGINT NOT NULL,
  author_id BIGINT NOT NULL,
  revision BIGINT NOT NULL,
  title VARCHAR(100) NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  occurred_on DATE NULL,
  time_label VARCHAR(50) NOT NULL DEFAULT '',
  location VARCHAR(80) NOT NULL DEFAULT '',
  link_url VARCHAR(2000) NOT NULL DEFAULT '',
  changed_at TIMESTAMP(6) NOT NULL,
  change_kind VARCHAR(20) NOT NULL,
  restored_from_id BIGINT NULL,
  CONSTRAINT uq_record_revision UNIQUE(target_type, target_id, revision),
  CONSTRAINT fk_revision_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
  CONSTRAINT fk_revision_contribution FOREIGN KEY(contribution_id) REFERENCES contribution(id) ON DELETE CASCADE
);
CREATE INDEX ix_revision_post ON record_revision(post_id, id);
CREATE TABLE record_file_cleanup (
  storage_key VARCHAR(120) PRIMARY KEY,
  created_at TIMESTAMP(6) NOT NULL,
  attempts INT NOT NULL DEFAULT 0
);
COMMENT ON TABLE record_deletion IS '记录及共同补充的删除来源与三十天恢复期限';
COMMENT ON TABLE record_revision IS '按作者保存的文字版本，不改变原内容的成员权限';
COMMENT ON TABLE record_file_cleanup IS '到期清理后待删除的无引用图片，失败可重试';
