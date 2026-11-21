-- MySQL 8.4 专用基线；保留 H2 已应用的 V1 不变。
-- MySQL 不允许 CHECK 列同时使用外键级联动作，圈子外键使用 RESTRICT。
CREATE TABLE app_user (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(32) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    display_name VARCHAR(30) NOT NULL,
    bio VARCHAR(200) NOT NULL DEFAULT '',
    avatar_color VARCHAR(20) NOT NULL DEFAULT 'sage',
    created_at TIMESTAMP NOT NULL
);

CREATE TABLE circle (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(40) NOT NULL,
    description VARCHAR(300) NOT NULL,
    cover_key VARCHAR(20) NOT NULL,
    owner_id BIGINT NOT NULL,
    visibility VARCHAR(20) NOT NULL DEFAULT 'PRIVATE',
    created_at TIMESTAMP NOT NULL,
    CONSTRAINT fk_circle_owner FOREIGN KEY (owner_id) REFERENCES app_user(id)
);
CREATE TABLE circle_member (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    circle_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    role VARCHAR(20) NOT NULL,
    joined_at TIMESTAMP NOT NULL,
    CONSTRAINT uq_circle_member UNIQUE(circle_id, user_id),
    CONSTRAINT fk_member_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE,
    CONSTRAINT fk_member_user FOREIGN KEY(user_id) REFERENCES app_user(id)
);
CREATE INDEX ix_member_user ON circle_member(user_id, circle_id);
CREATE TABLE circle_invite (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    circle_id BIGINT NOT NULL,
    created_by BIGINT NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMP NOT NULL,
    max_uses INT NOT NULL DEFAULT 20,
    use_count INT NOT NULL DEFAULT 0,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_invite_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE,
    CONSTRAINT fk_invite_user FOREIGN KEY(created_by) REFERENCES app_user(id)
);
CREATE TABLE post (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    author_id BIGINT NOT NULL,
    circle_id BIGINT,
    kind VARCHAR(20) NOT NULL,
    visibility VARCHAR(20) NOT NULL,
    title VARCHAR(100) NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    occurred_on DATE,
    time_label VARCHAR(50) NOT NULL DEFAULT '',
    location VARCHAR(80) NOT NULL DEFAULT '',
    link_url VARCHAR(2000) NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL,
    CONSTRAINT fk_post_author FOREIGN KEY(author_id) REFERENCES app_user(id),
    CONSTRAINT fk_post_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
    CONSTRAINT ck_post_scope CHECK ((visibility = 'CIRCLE' AND circle_id IS NOT NULL) OR (visibility = 'SELF' AND circle_id IS NULL)),
    CONSTRAINT ck_post_kind CHECK (kind IN ('NOTE', 'MEMORY'))
);
CREATE INDEX ix_post_circle_id ON post(circle_id, id);
CREATE INDEX ix_post_author_id ON post(author_id, id);
CREATE TABLE contribution (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    post_id BIGINT NOT NULL,
    author_id BIGINT NOT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL,
    CONSTRAINT fk_contribution_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
    CONSTRAINT fk_contribution_author FOREIGN KEY(author_id) REFERENCES app_user(id)
);
CREATE INDEX ix_contribution_post ON contribution(post_id, id);
CREATE TABLE media_asset (
    id VARCHAR(36) PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    post_id BIGINT,
    contribution_id BIGINT,
    storage_key VARCHAR(120) NOT NULL,
    content_type VARCHAR(30) NOT NULL,
    file_size BIGINT NOT NULL,
    width INT NOT NULL,
    height INT NOT NULL,
    created_at TIMESTAMP NOT NULL,
    CONSTRAINT fk_media_owner FOREIGN KEY(owner_id) REFERENCES app_user(id),
    CONSTRAINT fk_media_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
    CONSTRAINT fk_media_contribution FOREIGN KEY(contribution_id) REFERENCES contribution(id) ON DELETE CASCADE
);
CREATE INDEX ix_media_post ON media_asset(post_id, contribution_id);
CREATE TABLE comment_entry (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    post_id BIGINT NOT NULL,
    author_id BIGINT NOT NULL,
    body VARCHAR(2000) NOT NULL,
    created_at TIMESTAMP NOT NULL,
    CONSTRAINT fk_comment_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
    CONSTRAINT fk_comment_author FOREIGN KEY(author_id) REFERENCES app_user(id)
);
CREATE INDEX ix_comment_post ON comment_entry(post_id, id);
CREATE TABLE post_reaction (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    post_id BIGINT NOT NULL,
    created_at TIMESTAMP NOT NULL,
    CONSTRAINT uq_reaction UNIQUE(user_id, post_id),
    CONSTRAINT fk_reaction_user FOREIGN KEY(user_id) REFERENCES app_user(id),
    CONSTRAINT fk_reaction_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE
);
CREATE TABLE bookmark (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    post_id BIGINT NOT NULL,
    created_at TIMESTAMP NOT NULL,
    CONSTRAINT uq_bookmark UNIQUE(user_id, post_id),
    CONSTRAINT fk_bookmark_user FOREIGN KEY(user_id) REFERENCES app_user(id),
    CONSTRAINT fk_bookmark_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE
);
CREATE TABLE notification_entry (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    actor_id BIGINT NOT NULL,
    post_id BIGINT NOT NULL,
    kind VARCHAR(30) NOT NULL,
    body VARCHAR(200) NOT NULL,
    read_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL,
    CONSTRAINT fk_notification_user FOREIGN KEY(user_id) REFERENCES app_user(id),
    CONSTRAINT fk_notification_actor FOREIGN KEY(actor_id) REFERENCES app_user(id),
    CONSTRAINT fk_notification_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE
);
CREATE INDEX ix_notification_user ON notification_entry(user_id, id);
