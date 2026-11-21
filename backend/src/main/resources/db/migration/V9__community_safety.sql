ALTER TABLE post ADD COLUMN moderation_hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE comment_entry ADD COLUMN moderation_hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE contribution ADD COLUMN moderation_hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE notification_entry ADD COLUMN activity_id BIGINT NULL;

CREATE TABLE user_block (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  blocked_user_id BIGINT NOT NULL,
  created_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT uq_user_block UNIQUE(user_id, blocked_user_id),
  CONSTRAINT ck_block_not_self CHECK(user_id <> blocked_user_id),
  CONSTRAINT fk_block_user FOREIGN KEY(user_id) REFERENCES app_user(id),
  CONSTRAINT fk_block_target FOREIGN KEY(blocked_user_id) REFERENCES app_user(id)
);
CREATE INDEX ix_block_target ON user_block(blocked_user_id, user_id);

CREATE TABLE content_report (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  reporter_id BIGINT NOT NULL,
  target_type VARCHAR(20) NOT NULL,
  target_id BIGINT NOT NULL,
  post_id BIGINT NOT NULL,
  circle_id BIGINT NOT NULL,
  target_author_id BIGINT NOT NULL,
  reason VARCHAR(20) NOT NULL,
  details VARCHAR(1000) NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMP(6) NOT NULL,
  reviewer_id BIGINT NULL,
  reviewed_at TIMESTAMP(6) NULL,
  review_note VARCHAR(500) NOT NULL DEFAULT '',
  CONSTRAINT uq_content_report UNIQUE(reporter_id, target_type, target_id),
  CONSTRAINT ck_report_type CHECK(target_type IN ('POST', 'COMMENT', 'CONTRIBUTION')),
  CONSTRAINT ck_report_reason CHECK(reason IN ('SPAM', 'HARASSMENT', 'PRIVACY', 'OTHER')),
  CONSTRAINT ck_report_status CHECK(status IN ('PENDING', 'ACTIONED', 'DISMISSED')),
  CONSTRAINT fk_report_user FOREIGN KEY(reporter_id) REFERENCES app_user(id),
  CONSTRAINT fk_report_author FOREIGN KEY(target_author_id) REFERENCES app_user(id),
  CONSTRAINT fk_report_reviewer FOREIGN KEY(reviewer_id) REFERENCES app_user(id),
  CONSTRAINT fk_report_circle FOREIGN KEY(circle_id) REFERENCES circle(id)
);
CREATE INDEX ix_report_author_time ON content_report(reporter_id, created_at);
CREATE INDEX ix_report_queue ON content_report(status, circle_id, id);
CREATE INDEX ix_notification_activity ON notification_entry(post_id, kind, activity_id);

COMMENT ON COLUMN post.moderation_hidden IS '是否被审核隐藏，隐藏后正文及附件不可读';
COMMENT ON COLUMN comment_entry.moderation_hidden IS '评论是否被审核隐藏';
COMMENT ON COLUMN contribution.moderation_hidden IS '共同补充是否被审核隐藏，包含照片';
COMMENT ON COLUMN notification_entry.activity_id IS '触发通知的评论或共同补充主键，精准控制通知可见性';
COMMENT ON TABLE user_block IS '用户自行建立的屏蔽关系，撤销不改变反向关系';
COMMENT ON COLUMN user_block.id IS '屏蔽关系主键';
COMMENT ON COLUMN user_block.user_id IS '主动屏蔽的用户';
COMMENT ON COLUMN user_block.blocked_user_id IS '被屏蔽的用户，双方内容互不可见';
COMMENT ON COLUMN user_block.created_at IS '屏蔽建立时间，UTC';
COMMENT ON TABLE content_report IS '受原内容权限保护的举报及首次审核处置记录';
COMMENT ON COLUMN content_report.id IS '举报主键';
COMMENT ON COLUMN content_report.reporter_id IS '举报人，仅本人和授权审核流程使用';
COMMENT ON COLUMN content_report.target_type IS '对象类型：POST、COMMENT、CONTRIBUTION';
COMMENT ON COLUMN content_report.target_id IS '被举报对象主键，不复制内容快照';
COMMENT ON COLUMN content_report.post_id IS '原主记录主键，删除后保留关联编号';
COMMENT ON COLUMN content_report.circle_id IS '原圈子主键，审核仍需当前成员权限';
COMMENT ON COLUMN content_report.target_author_id IS '被举报作者，用于审核回避';
COMMENT ON COLUMN content_report.reason IS '固定原因：SPAM、HARASSMENT、PRIVACY、OTHER';
COMMENT ON COLUMN content_report.details IS '举报人主动填写的说明';
COMMENT ON COLUMN content_report.status IS '状态：PENDING 待处理、ACTIONED 已隐藏、DISMISSED 已驳回';
COMMENT ON COLUMN content_report.created_at IS '举报提交时间，UTC';
COMMENT ON COLUMN content_report.reviewer_id IS '实际审核用户，来自服务端授权';
COMMENT ON COLUMN content_report.reviewed_at IS '审核完成时间，UTC';
COMMENT ON COLUMN content_report.review_note IS '审核处置意见，只允许首次处置填写';
