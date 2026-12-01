CREATE TABLE notification_preference (
    user_id BIGINT PRIMARY KEY,
    comment_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    reply_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    mention_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    contribution_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    activity_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    anniversary_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    announcement_in_app BOOLEAN NOT NULL DEFAULT TRUE,
    announcement_email BOOLEAN NOT NULL DEFAULT FALSE,
    quiet_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    quiet_start VARCHAR(5) NOT NULL DEFAULT '22:00',
    quiet_end VARCHAR(5) NOT NULL DEFAULT '08:00',
    time_zone VARCHAR(60) NOT NULL DEFAULT 'Asia/Shanghai',
    repeat_minutes INT NOT NULL DEFAULT 30,
    revision BIGINT NOT NULL DEFAULT 0,
    subscribed_address VARCHAR(254),
    subscribed_at DATETIME(6),
    last_emailed_at DATETIME(6),
    last_email_attempt_at DATETIME(6),
    CONSTRAINT fk_notice_preference_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE TABLE circle_notification_mute (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    member_id BIGINT NOT NULL UNIQUE,
    user_id BIGINT NOT NULL,
    circle_id BIGINT NOT NULL,
    muted_until DATETIME(6),
    CONSTRAINT fk_notice_mute_member FOREIGN KEY(member_id) REFERENCES circle_member(id) ON DELETE CASCADE,
    CONSTRAINT fk_notice_mute_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
    CONSTRAINT fk_notice_mute_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE
);
CREATE INDEX ix_notice_mute_user ON circle_notification_mute(user_id, circle_id);
CREATE TABLE notification_delivery (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    event_key VARCHAR(100) NOT NULL,
    sent_at DATETIME(6) NOT NULL,
    CONSTRAINT uq_notification_delivery UNIQUE(user_id, event_key),
    CONSTRAINT fk_delivery_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
