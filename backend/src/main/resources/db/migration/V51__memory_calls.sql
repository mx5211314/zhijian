CREATE TABLE memory_call (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  circle_id BIGINT NOT NULL,
  organizer_id BIGINT NOT NULL,
  title VARCHAR(100) NOT NULL,
  prompt VARCHAR(2000) NOT NULL,
  deadline TIMESTAMP(6) NOT NULL,
  reveal_mode VARCHAR(20) NOT NULL,
  revision BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) NOT NULL,
  closed_at TIMESTAMP(6) NULL,
  revealed_at TIMESTAMP(6) NULL,
  result_post_id BIGINT NULL,
  CONSTRAINT fk_memory_call_circle FOREIGN KEY (circle_id) REFERENCES circle(id),
  CONSTRAINT fk_memory_call_organizer FOREIGN KEY (organizer_id) REFERENCES app_user(id),
  CONSTRAINT fk_memory_call_result FOREIGN KEY (result_post_id) REFERENCES post(id) ON DELETE SET NULL,
  CONSTRAINT ck_memory_call_mode CHECK (reveal_mode IN ('IMMEDIATE', 'SEALED'))
);
CREATE INDEX ix_memory_call_circle ON memory_call(circle_id, id);

CREATE TABLE memory_call_submission (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  call_id BIGINT NOT NULL,
  author_id BIGINT NOT NULL,
  body VARCHAR(5000) NOT NULL,
  revision BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  selected BOOLEAN NOT NULL DEFAULT FALSE,
  contribution_id BIGINT NULL,
  CONSTRAINT uq_memory_call_author UNIQUE(call_id, author_id),
  CONSTRAINT fk_submission_call FOREIGN KEY (call_id) REFERENCES memory_call(id) ON DELETE CASCADE,
  CONSTRAINT fk_submission_author FOREIGN KEY (author_id) REFERENCES app_user(id),
  CONSTRAINT fk_submission_contribution FOREIGN KEY (contribution_id) REFERENCES contribution(id) ON DELETE SET NULL
);
CREATE INDEX ix_memory_submission_call ON memory_call_submission(call_id, id);

ALTER TABLE media_asset ADD COLUMN memory_call_submission_id BIGINT NULL;
ALTER TABLE media_asset ADD CONSTRAINT fk_media_memory_submission FOREIGN KEY (memory_call_submission_id) REFERENCES memory_call_submission(id) ON DELETE CASCADE;
ALTER TABLE media_asset ADD CONSTRAINT ck_media_memory_exclusive CHECK (memory_call_submission_id IS NULL OR (post_id IS NULL AND contribution_id IS NULL AND cover_circle_id IS NULL AND avatar_user_id IS NULL AND profile_cover_user_id IS NULL AND capsule_entry_id IS NULL));
CREATE INDEX ix_media_memory_submission ON media_asset(memory_call_submission_id);

COMMENT ON TABLE memory_call IS '圈内回忆征集，密封投稿独立于普通记录';
COMMENT ON COLUMN memory_call.deadline IS 'UTC 截止时间，写入与揭晓均由服务端判断';
COMMENT ON COLUMN memory_call.revealed_at IS '首次揭晓时间，结果删除后仍阻止再次揭晓';
COMMENT ON TABLE memory_call_submission IS '每位当前成员每场征集的一份独立投稿';
COMMENT ON COLUMN memory_call_submission.selected IS '已收录后不再返回快照，改由现有共同补充读取';
COMMENT ON COLUMN media_asset.memory_call_submission_id IS '投稿照片独占引用，揭晓时原子转移到共同补充';
