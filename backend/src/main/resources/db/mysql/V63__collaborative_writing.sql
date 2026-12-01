CREATE TABLE draft_collaboration (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '多人协作会话主键',
  draft_id BIGINT NOT NULL COMMENT '作者私有云端草稿',
  author_id BIGINT NOT NULL COMMENT '最终审阅和发布者',
  circle_id BIGINT NOT NULL COMMENT '协作期间的目标私密圈子',
  created_at TIMESTAMP(6) NOT NULL COMMENT '创建时间，UTC',
  CONSTRAINT uq_draft_collaboration_draft UNIQUE (draft_id),
  CONSTRAINT fk_collaboration_draft FOREIGN KEY (draft_id) REFERENCES post_draft(id) ON DELETE CASCADE,
  CONSTRAINT fk_collaboration_author FOREIGN KEY (author_id) REFERENCES app_user(id),
  CONSTRAINT fk_collaboration_circle FOREIGN KEY (circle_id) REFERENCES circle(id)
) COMMENT='显式邀请圈友共同编辑的草稿会话';
CREATE INDEX ix_collaboration_author ON draft_collaboration(author_id, id);
CREATE INDEX ix_collaboration_circle ON draft_collaboration(circle_id, id);

CREATE TABLE draft_collaborator (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '受邀协作者关系主键',
  collaboration_id BIGINT NOT NULL COMMENT '协作会话',
  user_id BIGINT NOT NULL COMMENT '明确受邀的用户',
  invited_at TIMESTAMP(6) NOT NULL COMMENT '邀请时间，UTC',
  CONSTRAINT uq_draft_collaborator UNIQUE (collaboration_id, user_id),
  CONSTRAINT fk_collaborator_session FOREIGN KEY (collaboration_id) REFERENCES draft_collaboration(id) ON DELETE CASCADE,
  CONSTRAINT fk_collaborator_user FOREIGN KEY (user_id) REFERENCES app_user(id)
) COMMENT='协作者白名单；读取还需验证仍为当前圈成员';
CREATE INDEX ix_draft_collaborator_user ON draft_collaborator(user_id, collaboration_id);

CREATE TABLE draft_collaboration_section (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '协作分段主键',
  collaboration_id BIGINT NOT NULL COMMENT '协作会话',
  title VARCHAR(100) NOT NULL COMMENT '分段标题',
  body TEXT NOT NULL COMMENT '分段正文',
  claimant_id BIGINT NULL COMMENT '认领者；空表示未认领',
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN 未认领、CLAIMED 已认领、COMPLETED 已完成',
  revision BIGINT NOT NULL DEFAULT 0 COMMENT '分段乐观锁修订号',
  created_at TIMESTAMP(6) NOT NULL COMMENT '创建时间，UTC',
  updated_at TIMESTAMP(6) NOT NULL COMMENT '更新时间，UTC',
  CONSTRAINT fk_collaboration_section_session FOREIGN KEY (collaboration_id) REFERENCES draft_collaboration(id) ON DELETE CASCADE,
  CONSTRAINT fk_collaboration_section_claimant FOREIGN KEY (claimant_id) REFERENCES app_user(id),
  CONSTRAINT ck_collaboration_section_status CHECK (status IN ('OPEN','CLAIMED','COMPLETED'))
) COMMENT='旅行、聚会或共同故事的独立认领分段';
CREATE INDEX ix_collaboration_section_session ON draft_collaboration_section(collaboration_id, id);

CREATE TABLE draft_collaboration_suggestion (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '修改建议主键',
  collaboration_id BIGINT NOT NULL COMMENT '协作会话',
  section_id BIGINT NOT NULL COMMENT '建议所属分段',
  author_id BIGINT NOT NULL COMMENT '建议提交人',
  proposed_body TEXT NOT NULL COMMENT '完整替换正文',
  note VARCHAR(500) NOT NULL DEFAULT '' COMMENT '建议说明',
  base_section_revision BIGINT NOT NULL COMMENT '提交建议时分段修订号，避免采纳过期内容',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING 待审、ACCEPTED 已采纳、REJECTED 已驳回',
  revision BIGINT NOT NULL DEFAULT 0 COMMENT '建议裁决修订号',
  decided_at TIMESTAMP(6) NULL COMMENT '作者裁决时间，UTC',
  created_at TIMESTAMP(6) NOT NULL COMMENT '提交时间，UTC',
  CONSTRAINT fk_collaboration_suggestion_session FOREIGN KEY (collaboration_id) REFERENCES draft_collaboration(id) ON DELETE CASCADE,
  CONSTRAINT fk_collaboration_suggestion_section FOREIGN KEY (section_id) REFERENCES draft_collaboration_section(id) ON DELETE CASCADE,
  CONSTRAINT fk_collaboration_suggestion_author FOREIGN KEY (author_id) REFERENCES app_user(id),
  CONSTRAINT ck_collaboration_suggestion_status CHECK (status IN ('PENDING','ACCEPTED','REJECTED'))
) COMMENT='建议独立留存，仅草稿作者可以裁决';
CREATE INDEX ix_collaboration_suggestion_session ON draft_collaboration_suggestion(collaboration_id, status, id);
