ALTER TABLE circle_activity ADD COLUMN registration_deadline DATETIME(6) NULL;
CREATE TABLE circle_anniversary (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, circle_id BIGINT NOT NULL, creator_id BIGINT NOT NULL,
 title VARCHAR(80) NOT NULL, description VARCHAR(2000) NOT NULL DEFAULT '', occurred_on DATE NOT NULL,
 revision BIGINT NOT NULL DEFAULT 0, request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL,
 created_at DATETIME(6) NOT NULL, updated_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_anniv_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
 CONSTRAINT fk_anniv_creator FOREIGN KEY(creator_id) REFERENCES app_user(id),
 CONSTRAINT uq_anniv_request UNIQUE(circle_id, creator_id, request_key)
);
CREATE INDEX ix_anniv_circle ON circle_anniversary(circle_id, id);
CREATE TABLE occasion_reminder (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, member_id BIGINT NOT NULL, activity_id BIGINT NULL, anniversary_id BIGINT NULL,
 enabled BOOLEAN NOT NULL, minutes_before INT NOT NULL, last_occurrence VARCHAR(80) NULL,
 CONSTRAINT fk_reminder_member FOREIGN KEY(member_id) REFERENCES circle_member(id) ON DELETE CASCADE,
 CONSTRAINT fk_reminder_activity FOREIGN KEY(activity_id) REFERENCES circle_activity(id) ON DELETE CASCADE,
 CONSTRAINT fk_reminder_anniv FOREIGN KEY(anniversary_id) REFERENCES circle_anniversary(id) ON DELETE CASCADE,
 CONSTRAINT uq_reminder_activity UNIQUE(member_id, activity_id),
 CONSTRAINT uq_reminder_anniv UNIQUE(member_id, anniversary_id),
 CONSTRAINT ck_reminder_target CHECK((activity_id IS NULL) <> (anniversary_id IS NULL)),
 CONSTRAINT ck_reminder_minutes CHECK(minutes_before IN (0,15,30,60,120,1440,4320,10080,20160,43200))
);
CREATE INDEX ix_reminder_due ON occasion_reminder(enabled, id);
CREATE TABLE occasion_notice (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, member_id BIGINT NOT NULL, actor_id BIGINT NOT NULL,
 activity_id BIGINT NULL, anniversary_id BIGINT NULL, dedupe_key VARCHAR(190) NOT NULL,
 kind VARCHAR(32) NOT NULL, body VARCHAR(500) NOT NULL, read_at DATETIME(6) NULL, created_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_onotice_member FOREIGN KEY(member_id) REFERENCES circle_member(id) ON DELETE CASCADE,
 CONSTRAINT fk_onotice_actor FOREIGN KEY(actor_id) REFERENCES app_user(id),
 CONSTRAINT fk_onotice_activity FOREIGN KEY(activity_id) REFERENCES circle_activity(id) ON DELETE CASCADE,
 CONSTRAINT fk_onotice_anniv FOREIGN KEY(anniversary_id) REFERENCES circle_anniversary(id) ON DELETE CASCADE,
 CONSTRAINT uq_onotice_dedupe UNIQUE(member_id, dedupe_key),
 CONSTRAINT ck_onotice_target CHECK((activity_id IS NULL) <> (anniversary_id IS NULL))
);
CREATE INDEX ix_onotice_member ON occasion_notice(member_id, id);
