-- 补齐审阅流程已使用的来源、暂存与发布确认，保留既有协作数据。
ALTER TABLE draft_collaboration_section ADD COLUMN source_author_id BIGINT;
ALTER TABLE draft_collaboration_section ADD CONSTRAINT fk_collaboration_source_author FOREIGN KEY(source_author_id) REFERENCES app_user(id);
ALTER TABLE draft_collaboration_suggestion ADD COLUMN staged_at TIMESTAMP(6);
ALTER TABLE draft_collaboration_suggestion DROP CONSTRAINT ck_collaboration_suggestion_status;
ALTER TABLE draft_collaboration_suggestion ADD CONSTRAINT ck_collaboration_suggestion_status CHECK(status IN ('PENDING','STAGED','ACCEPTED','REJECTED'));
CREATE TABLE post_collaboration_review (
 post_id BIGINT PRIMARY KEY, confirmer_id BIGINT NOT NULL, confirmed_at TIMESTAMP(6) NOT NULL, body_sha256 VARCHAR(64) NOT NULL,
 CONSTRAINT fk_post_review_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
 CONSTRAINT fk_post_review_confirmer FOREIGN KEY(confirmer_id) REFERENCES app_user(id)
);
CREATE TABLE post_collaboration_attribution (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, post_id BIGINT NOT NULL, position INT NOT NULL, section_title VARCHAR(100) NOT NULL, source_author_id BIGINT NOT NULL,
 CONSTRAINT fk_post_attribution_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
 CONSTRAINT fk_post_attribution_author FOREIGN KEY(source_author_id) REFERENCES app_user(id),
 CONSTRAINT uq_post_attribution_position UNIQUE(post_id,position)
);
COMMENT ON TABLE post_collaboration_review IS '共同回忆发布确认审计';
COMMENT ON TABLE post_collaboration_attribution IS '共同回忆分段来源审计';
COMMENT ON COLUMN draft_collaboration_section.source_author_id IS '当前分段正文的来源作者';
COMMENT ON COLUMN draft_collaboration_suggestion.staged_at IS '建议暂存时间，UTC';
