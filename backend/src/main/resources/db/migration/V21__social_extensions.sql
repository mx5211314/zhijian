CREATE TABLE social_identity (
  user_id BIGINT PRIMARY KEY, author_key VARCHAR(36) NOT NULL UNIQUE,
  CONSTRAINT fk_social_identity_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE TABLE social_preference (
  user_id BIGINT PRIMARY KEY, receive_mode VARCHAR(12) NOT NULL DEFAULT 'REQUESTS', interests VARCHAR(160) NOT NULL DEFAULT '',
  CONSTRAINT ck_social_mode CHECK(receive_mode IN ('REQUESTS','CIRCLE','NOBODY')),
  CONSTRAINT fk_social_preference_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE TABLE direct_conversation (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, lower_user_id BIGINT NOT NULL, upper_user_id BIGINT NOT NULL, requester_id BIGINT NOT NULL,
  status VARCHAR(12) NOT NULL, lower_read_id BIGINT NOT NULL DEFAULT 0, upper_read_id BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) NOT NULL, updated_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT uq_direct_pair UNIQUE(lower_user_id,upper_user_id),
  CONSTRAINT ck_direct_pair CHECK(lower_user_id < upper_user_id),
  CONSTRAINT ck_direct_status CHECK(status IN ('PENDING','ACCEPTED','DECLINED','REFUSED')),
  CONSTRAINT fk_direct_lower FOREIGN KEY(lower_user_id) REFERENCES app_user(id),
  CONSTRAINT fk_direct_upper FOREIGN KEY(upper_user_id) REFERENCES app_user(id),
  CONSTRAINT fk_direct_requester FOREIGN KEY(requester_id) REFERENCES app_user(id)
);
CREATE INDEX ix_direct_lower ON direct_conversation(lower_user_id,id);
CREATE INDEX ix_direct_upper ON direct_conversation(upper_user_id,id);
CREATE TABLE direct_message (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, conversation_id BIGINT NOT NULL, sender_id BIGINT NOT NULL,
  body VARCHAR(2000) NOT NULL, request_key VARCHAR(36) NOT NULL, removed BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT uq_direct_message_request UNIQUE(sender_id,request_key),
  CONSTRAINT fk_message_conversation FOREIGN KEY(conversation_id) REFERENCES direct_conversation(id) ON DELETE CASCADE,
  CONSTRAINT fk_message_sender FOREIGN KEY(sender_id) REFERENCES app_user(id)
);
CREATE INDEX ix_direct_message_page ON direct_message(conversation_id,id);
CREATE INDEX ix_direct_message_rate ON direct_message(sender_id,created_at);
CREATE TABLE direct_message_report (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, reporter_id BIGINT NOT NULL, message_id BIGINT NOT NULL, target_user_id BIGINT NOT NULL,
  body_snapshot VARCHAR(2000) NOT NULL, reason VARCHAR(20) NOT NULL, details VARCHAR(1000) NOT NULL DEFAULT '',
  status VARCHAR(12) NOT NULL DEFAULT 'PENDING', created_at TIMESTAMP(6) NOT NULL, reviewer_id BIGINT NULL, reviewed_at TIMESTAMP(6) NULL, review_note VARCHAR(500) NOT NULL DEFAULT '',
  CONSTRAINT uq_direct_report UNIQUE(reporter_id,message_id),
  CONSTRAINT ck_direct_report_reason CHECK(reason IN ('SPAM','HARASSMENT','PRIVACY','OTHER')),
  CONSTRAINT ck_direct_report_status CHECK(status IN ('PENDING','ACTIONED','DISMISSED')),
  CONSTRAINT fk_direct_reporter FOREIGN KEY(reporter_id) REFERENCES app_user(id),
  CONSTRAINT fk_direct_report_message FOREIGN KEY(message_id) REFERENCES direct_message(id),
  CONSTRAINT fk_direct_report_target FOREIGN KEY(target_user_id) REFERENCES app_user(id),
  CONSTRAINT fk_direct_reviewer FOREIGN KEY(reviewer_id) REFERENCES app_user(id)
);
CREATE INDEX ix_direct_report_queue ON direct_message_report(status,id);
CREATE INDEX ix_direct_report_rate ON direct_message_report(reporter_id,created_at);
CREATE TABLE discovery_entry (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, post_id BIGINT NOT NULL UNIQUE, tags VARCHAR(160) NOT NULL DEFAULT '', created_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_discovery_publication FOREIGN KEY(post_id) REFERENCES post_publication(post_id) ON DELETE CASCADE
);
CREATE TABLE author_follow (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id BIGINT NOT NULL, author_id BIGINT NOT NULL, created_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT uq_author_follow UNIQUE(user_id,author_id), CONSTRAINT ck_follow_self CHECK(user_id <> author_id),
  CONSTRAINT fk_follow_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT fk_follow_author FOREIGN KEY(author_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE TABLE public_social_activity (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, activity_key VARCHAR(36) NOT NULL UNIQUE, author_id BIGINT NOT NULL, title VARCHAR(80) NOT NULL,
  description VARCHAR(2000) NOT NULL DEFAULT '', starts_at TIMESTAMP(6) NOT NULL, ends_at TIMESTAMP(6) NOT NULL, location VARCHAR(120) NOT NULL DEFAULT '',
  tags VARCHAR(160) NOT NULL DEFAULT '', revision BIGINT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT TRUE,
  request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL, created_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT uq_public_activity_request UNIQUE(author_id,request_key), CONSTRAINT ck_public_activity_time CHECK(ends_at > starts_at),
  CONSTRAINT fk_public_activity_author FOREIGN KEY(author_id) REFERENCES app_user(id)
);
CREATE INDEX ix_public_activity_discover ON public_social_activity(active,id);
COMMENT ON TABLE direct_message IS '双方独立私信，纯文本，接收申请后继续聊天';
COMMENT ON TABLE discovery_entry IS '作者另行确认加入发现的公开版本，分享授权撤回即级联删除';
COMMENT ON TABLE public_social_activity IS '作者独立确认的公开活动，不引用任何圈内活动或成员';
