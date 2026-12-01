CREATE TABLE time_capsule (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, creator_id BIGINT NOT NULL, circle_id BIGINT NULL,
 mode VARCHAR(16) NOT NULL, title VARCHAR(80) NOT NULL, opens_on DATE NOT NULL,
 opens_at DATETIME(6) NOT NULL, created_at DATETIME(6) NOT NULL, notified_at DATETIME(6) NULL,
 request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL,
 CONSTRAINT fk_capsule_creator FOREIGN KEY(creator_id) REFERENCES app_user(id),
 CONSTRAINT fk_capsule_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
 CONSTRAINT uq_capsule_request UNIQUE(creator_id, request_key),
 CONSTRAINT ck_capsule_mode CHECK(mode IN ('SELF','FRIENDS','GROUP')),
 CONSTRAINT ck_capsule_scope CHECK((mode='SELF' AND circle_id IS NULL) OR (mode<>'SELF' AND circle_id IS NOT NULL))
);
CREATE INDEX ix_capsule_due ON time_capsule(notified_at, opens_at, id);
CREATE TABLE capsule_participant (
 capsule_id BIGINT NOT NULL, user_id BIGINT NOT NULL, member_id BIGINT NULL, can_write BOOLEAN NOT NULL,
 PRIMARY KEY(capsule_id, user_id),
 CONSTRAINT fk_cparticipant_capsule FOREIGN KEY(capsule_id) REFERENCES time_capsule(id) ON DELETE CASCADE,
 CONSTRAINT fk_cparticipant_user FOREIGN KEY(user_id) REFERENCES app_user(id),
 CONSTRAINT fk_cparticipant_member FOREIGN KEY(member_id) REFERENCES circle_member(id) ON DELETE SET NULL
);
CREATE INDEX ix_cparticipant_user ON capsule_participant(user_id, capsule_id);
CREATE TABLE capsule_entry (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, capsule_id BIGINT NOT NULL, author_id BIGINT NOT NULL,
 body TEXT NOT NULL, sealed_at DATETIME(6) NOT NULL, request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL,
 CONSTRAINT fk_centry_participant FOREIGN KEY(capsule_id, author_id) REFERENCES capsule_participant(capsule_id, user_id),
 CONSTRAINT uq_centry_author UNIQUE(capsule_id, author_id)
);
ALTER TABLE media_asset ADD COLUMN capsule_entry_id BIGINT NULL;
ALTER TABLE media_asset ADD CONSTRAINT fk_media_capsule_entry FOREIGN KEY(capsule_entry_id) REFERENCES capsule_entry(id);
ALTER TABLE media_asset ADD CONSTRAINT ck_media_capsule_exclusive CHECK(capsule_entry_id IS NULL OR (post_id IS NULL AND contribution_id IS NULL AND cover_circle_id IS NULL AND avatar_user_id IS NULL AND profile_cover_user_id IS NULL));
CREATE INDEX ix_media_capsule_entry ON media_asset(capsule_entry_id, sort_index);
CREATE TABLE capsule_notice (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, capsule_id BIGINT NOT NULL, user_id BIGINT NOT NULL,
 kind VARCHAR(24) NOT NULL, created_at DATETIME(6) NOT NULL, read_at DATETIME(6) NULL,
 CONSTRAINT fk_cnotice_participant FOREIGN KEY(capsule_id, user_id) REFERENCES capsule_participant(capsule_id, user_id) ON DELETE CASCADE,
 CONSTRAINT uq_cnotice_dedupe UNIQUE(capsule_id, user_id, kind),
 CONSTRAINT ck_cnotice_kind CHECK(kind IN ('INVITED','OPENED'))
);
CREATE INDEX ix_cnotice_user ON capsule_notice(user_id, id);
