-- 补齐审阅流程已使用的来源、暂存与发布确认，保留既有协作数据。
ALTER TABLE draft_collaboration_section ADD COLUMN source_author_id BIGINT COMMENT '当前分段正文的来源作者';
ALTER TABLE draft_collaboration_section ADD CONSTRAINT fk_collaboration_source_author FOREIGN KEY(source_author_id) REFERENCES app_user(id);
ALTER TABLE draft_collaboration_suggestion ADD COLUMN staged_at TIMESTAMP(6) COMMENT '建议暂存时间，UTC';
ALTER TABLE draft_collaboration_suggestion DROP CHECK ck_collaboration_suggestion_status;
ALTER TABLE draft_collaboration_suggestion ADD CONSTRAINT ck_collaboration_suggestion_status CHECK(status IN ('PENDING','STAGED','ACCEPTED','REJECTED'));
CREATE TABLE post_collaboration_review (
 post_id BIGINT PRIMARY KEY COMMENT '发布记录', confirmer_id BIGINT NOT NULL COMMENT '最终确认人', confirmed_at TIMESTAMP(6) NOT NULL COMMENT '确认时间，UTC', body_sha256 VARCHAR(64) NOT NULL COMMENT '确认正文摘要',
 CONSTRAINT fk_post_review_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
 CONSTRAINT fk_post_review_confirmer FOREIGN KEY(confirmer_id) REFERENCES app_user(id)
) COMMENT='共同回忆发布确认审计';
CREATE TABLE post_collaboration_attribution (
 id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '来源审计主键', post_id BIGINT NOT NULL COMMENT '发布记录', position INT NOT NULL COMMENT '分段顺序', section_title VARCHAR(100) NOT NULL COMMENT '分段标题', source_author_id BIGINT NOT NULL COMMENT '来源作者',
 CONSTRAINT fk_post_attribution_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
 CONSTRAINT fk_post_attribution_author FOREIGN KEY(source_author_id) REFERENCES app_user(id),
 CONSTRAINT uq_post_attribution_position UNIQUE(post_id,position)
) COMMENT='共同回忆分段来源审计';
