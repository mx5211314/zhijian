ALTER TABLE post ADD COLUMN pin_position INT;
CREATE INDEX ix_post_circle_pin ON post(circle_id, pin_position);
ALTER TABLE comment_entry ADD COLUMN reply_to_comment_id BIGINT;
ALTER TABLE comment_entry ADD COLUMN thread_root_id BIGINT;
CREATE INDEX ix_comment_thread ON comment_entry(post_id, thread_root_id, id);
ALTER TABLE notification_entry ADD COLUMN target_type VARCHAR(20);
UPDATE notification_entry SET target_type = CASE WHEN kind = 'COMMENT' THEN 'COMMENT' ELSE 'CONTRIBUTION' END;
ALTER TABLE post_draft ADD COLUMN mention_user_ids VARCHAR(1000) NOT NULL DEFAULT '[]';
CREATE TABLE content_mention (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  post_id BIGINT NOT NULL,
  target_type VARCHAR(20) NOT NULL,
  activity_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  CONSTRAINT fk_mention_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
  CONSTRAINT fk_mention_user FOREIGN KEY(user_id) REFERENCES app_user(id),
  CONSTRAINT uq_content_mention UNIQUE(post_id, target_type, activity_id, user_id)
);
CREATE TABLE circle_poll (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  circle_id BIGINT NOT NULL,
  creator_id BIGINT NOT NULL,
  question VARCHAR(100) NOT NULL,
  multiple BOOLEAN NOT NULL,
  closes_at DATETIME(6) NOT NULL,
  allow_change BOOLEAN NOT NULL,
  results_visibility VARCHAR(20) NOT NULL,
  request_key VARCHAR(36) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  CONSTRAINT fk_poll_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
  CONSTRAINT fk_poll_creator FOREIGN KEY(creator_id) REFERENCES app_user(id),
  CONSTRAINT uq_poll_request UNIQUE(circle_id, creator_id, request_key),
  CONSTRAINT ck_poll_visibility CHECK(results_visibility IN ('ALWAYS', 'AFTER_VOTE', 'AFTER_CLOSE'))
);
CREATE INDEX ix_poll_circle ON circle_poll(circle_id, id);
CREATE TABLE poll_option (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  poll_id BIGINT NOT NULL,
  label VARCHAR(100) NOT NULL,
  position INT NOT NULL,
  CONSTRAINT fk_option_poll FOREIGN KEY(poll_id) REFERENCES circle_poll(id) ON DELETE CASCADE,
  CONSTRAINT uq_poll_position UNIQUE(poll_id, position)
);
CREATE TABLE poll_ballot (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  poll_id BIGINT NOT NULL,
  member_id BIGINT NOT NULL,
  revision BIGINT NOT NULL DEFAULT 1,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  CONSTRAINT fk_ballot_poll FOREIGN KEY(poll_id) REFERENCES circle_poll(id) ON DELETE CASCADE,
  CONSTRAINT fk_ballot_member FOREIGN KEY(member_id) REFERENCES circle_member(id) ON DELETE CASCADE,
  CONSTRAINT uq_poll_member UNIQUE(poll_id, member_id)
);
CREATE TABLE poll_choice (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ballot_id BIGINT NOT NULL,
  option_id BIGINT NOT NULL,
  CONSTRAINT fk_choice_ballot FOREIGN KEY(ballot_id) REFERENCES poll_ballot(id) ON DELETE CASCADE,
  CONSTRAINT fk_choice_option FOREIGN KEY(option_id) REFERENCES poll_option(id) ON DELETE CASCADE,
  CONSTRAINT uq_ballot_option UNIQUE(ballot_id, option_id)
);
