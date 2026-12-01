CREATE TABLE circle_member_action (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  circle_id BIGINT NOT NULL,
  actor_id BIGINT NOT NULL,
  member_id BIGINT NOT NULL,
  action VARCHAR(24) NOT NULL,
  reason VARCHAR(200) NOT NULL,
  created_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_member_action_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE,
  CONSTRAINT fk_member_action_actor FOREIGN KEY(actor_id) REFERENCES app_user(id),
  CONSTRAINT fk_member_action_member FOREIGN KEY(member_id) REFERENCES app_user(id),
  CONSTRAINT ck_member_action_type CHECK(action IN ('ROLE_CHANGED','MEMBER_REMOVED','MEMBER_LEFT','OWNER_TRANSFERRED'))
);
CREATE INDEX ix_member_action_circle ON circle_member_action(circle_id, id);
