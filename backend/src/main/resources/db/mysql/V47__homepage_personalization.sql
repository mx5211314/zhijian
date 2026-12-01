CREATE TABLE homepage_preference (
 user_id BIGINT PRIMARY KEY,
 favorite_circle_ids VARCHAR(4000) NOT NULL DEFAULT '',
 circle_id BIGINT NULL,
 kind VARCHAR(12) NOT NULL DEFAULT 'ALL',
 density VARCHAR(8) NOT NULL DEFAULT 'COMPACT',
 updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 CONSTRAINT fk_home_preference_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
 CONSTRAINT ck_home_kind CHECK(kind IN ('ALL','NOTE','MEMORY','PHOTOS')),
 CONSTRAINT ck_home_density CHECK(density IN ('COMPACT','LARGE'))
);
CREATE TABLE homepage_recent_visit (
 user_id BIGINT NOT NULL,
 post_id BIGINT NOT NULL,
 viewed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 PRIMARY KEY(user_id, post_id),
 CONSTRAINT fk_home_recent_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
 CONSTRAINT fk_home_recent_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE
);
CREATE INDEX ix_home_recent_user_time ON homepage_recent_visit(user_id, viewed_at);
