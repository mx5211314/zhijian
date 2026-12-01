CREATE TABLE photo_person_tag (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    media_id VARCHAR(36) NOT NULL,
    post_id BIGINT NOT NULL,
    contribution_id BIGINT,
    member_id BIGINT,
    creator_id BIGINT NOT NULL,
    person_key VARCHAR(80) NOT NULL,
    name VARCHAR(60) NOT NULL DEFAULT '',
    position_x INT NOT NULL,
    position_y INT NOT NULL,
    state VARCHAR(12) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    CONSTRAINT fk_photo_tag_media FOREIGN KEY(media_id) REFERENCES media_asset(id) ON DELETE CASCADE,
    CONSTRAINT fk_photo_tag_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
    CONSTRAINT fk_photo_tag_contribution FOREIGN KEY(contribution_id) REFERENCES contribution(id) ON DELETE CASCADE,
    CONSTRAINT fk_photo_tag_member FOREIGN KEY(member_id) REFERENCES circle_member(id) ON DELETE CASCADE,
    CONSTRAINT fk_photo_tag_creator FOREIGN KEY(creator_id) REFERENCES app_user(id),
    CONSTRAINT uq_photo_tag_person UNIQUE(media_id, person_key),
    CONSTRAINT ck_photo_tag_position CHECK(position_x BETWEEN 0 AND 10000 AND position_y BETWEEN 0 AND 10000),
    CONSTRAINT ck_photo_tag_state CHECK((member_id IS NULL AND state = 'NAMED') OR (member_id IS NOT NULL AND state IN ('PENDING', 'CONFIRMED')))
);
CREATE INDEX ix_photo_tag_member ON photo_person_tag(member_id, state, media_id);
CREATE INDEX ix_photo_tag_person ON photo_person_tag(person_key, media_id);
CREATE TABLE photo_group_story (
    media_id VARCHAR(36) PRIMARY KEY,
    post_id BIGINT NOT NULL,
    contribution_id BIGINT,
    story VARCHAR(2000) NOT NULL DEFAULT '',
    revision BIGINT NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    CONSTRAINT fk_photo_story_media FOREIGN KEY(media_id) REFERENCES media_asset(id) ON DELETE CASCADE,
    CONSTRAINT fk_photo_story_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
    CONSTRAINT fk_photo_story_contribution FOREIGN KEY(contribution_id) REFERENCES contribution(id) ON DELETE CASCADE
);
