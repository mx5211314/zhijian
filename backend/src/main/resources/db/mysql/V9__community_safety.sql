ALTER TABLE post ADD COLUMN moderation_hidden BOOLEAN NOT NULL DEFAULT FALSE COMMENT '是否被审核隐藏，隐藏后正文及附件不可读';
ALTER TABLE comment_entry ADD COLUMN moderation_hidden BOOLEAN NOT NULL DEFAULT FALSE COMMENT '评论是否被审核隐藏';
ALTER TABLE contribution ADD COLUMN moderation_hidden BOOLEAN NOT NULL DEFAULT FALSE COMMENT '共同补充是否被审核隐藏，包含照片';
ALTER TABLE notification_entry ADD COLUMN activity_id BIGINT NULL COMMENT '触发通知的评论或共同补充主键，精准控制通知可见性';

CREATE TABLE user_block (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '屏蔽关系主键',
  user_id BIGINT NOT NULL COMMENT '主动屏蔽的用户',
  blocked_user_id BIGINT NOT NULL COMMENT '被屏蔽的用户，双方内容互不可见',
  created_at TIMESTAMP(6) NOT NULL COMMENT '屏蔽建立时间，UTC',
  CONSTRAINT uq_user_block UNIQUE(user_id, blocked_user_id),
  CONSTRAINT ck_block_not_self CHECK(user_id <> blocked_user_id),
  CONSTRAINT fk_block_user FOREIGN KEY(user_id) REFERENCES app_user(id),
  CONSTRAINT fk_block_target FOREIGN KEY(blocked_user_id) REFERENCES app_user(id)
) COMMENT='用户自行建立的屏蔽关系，撤销不改变反向关系';
CREATE INDEX ix_block_target ON user_block(blocked_user_id, user_id);

CREATE TABLE content_report (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '举报主键',
  reporter_id BIGINT NOT NULL COMMENT '举报人，仅本人和授权审核流程使用',
  target_type VARCHAR(20) NOT NULL COMMENT '对象类型：POST、COMMENT、CONTRIBUTION',
  target_id BIGINT NOT NULL COMMENT '被举报对象主键，不复制内容快照',
  post_id BIGINT NOT NULL COMMENT '原主记录主键，删除后保留关联编号',
  circle_id BIGINT NOT NULL COMMENT '原圈子主键，审核仍需当前成员权限',
  target_author_id BIGINT NOT NULL COMMENT '被举报作者，用于审核回避',
  reason VARCHAR(20) NOT NULL COMMENT '固定原因：SPAM、HARASSMENT、PRIVACY、OTHER',
  details VARCHAR(1000) NOT NULL DEFAULT '' COMMENT '举报人主动填写的说明',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT '状态：PENDING 待处理、ACTIONED 已隐藏、DISMISSED 已驳回',
  created_at TIMESTAMP(6) NOT NULL COMMENT '举报提交时间，UTC',
  reviewer_id BIGINT NULL COMMENT '实际审核用户，来自服务端授权',
  reviewed_at TIMESTAMP(6) NULL COMMENT '审核完成时间，UTC',
  review_note VARCHAR(500) NOT NULL DEFAULT '' COMMENT '审核处置意见，只允许首次处置填写',
  CONSTRAINT uq_content_report UNIQUE(reporter_id, target_type, target_id),
  CONSTRAINT ck_report_type CHECK(target_type IN ('POST', 'COMMENT', 'CONTRIBUTION')),
  CONSTRAINT ck_report_reason CHECK(reason IN ('SPAM', 'HARASSMENT', 'PRIVACY', 'OTHER')),
  CONSTRAINT ck_report_status CHECK(status IN ('PENDING', 'ACTIONED', 'DISMISSED')),
  CONSTRAINT fk_report_user FOREIGN KEY(reporter_id) REFERENCES app_user(id),
  CONSTRAINT fk_report_author FOREIGN KEY(target_author_id) REFERENCES app_user(id),
  CONSTRAINT fk_report_reviewer FOREIGN KEY(reviewer_id) REFERENCES app_user(id),
  CONSTRAINT fk_report_circle FOREIGN KEY(circle_id) REFERENCES circle(id)
) COMMENT='受原内容权限保护的举报及首次审核处置记录';
CREATE INDEX ix_report_author_time ON content_report(reporter_id, created_at);
CREATE INDEX ix_report_queue ON content_report(status, circle_id, id);
CREATE INDEX ix_notification_activity ON notification_entry(post_id, kind, activity_id);
