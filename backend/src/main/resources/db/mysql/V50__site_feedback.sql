CREATE TABLE site_feedback (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    category VARCHAR(32) NOT NULL,
    description VARCHAR(4000) NOT NULL,
    page_path VARCHAR(240) NOT NULL DEFAULT '',
    screenshot_bytes MEDIUMBLOB NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    CONSTRAINT fk_site_feedback_user FOREIGN KEY(user_id) REFERENCES app_user(id),
    CONSTRAINT ck_site_feedback_category CHECK(category IN ('DISPLAY_ISSUE', 'OPERATION_FAILURE', 'FEATURE_SUGGESTION')),
    CONSTRAINT ck_site_feedback_status CHECK(status IN ('PENDING', 'PROCESSING', 'RESOLVED'))
);
CREATE INDEX ix_site_feedback_user ON site_feedback(user_id, id);
CREATE INDEX ix_site_feedback_status ON site_feedback(status, id);

CREATE TABLE site_feedback_message (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    feedback_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    author_role VARCHAR(12) NOT NULL,
    body VARCHAR(4000) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    CONSTRAINT fk_feedback_message_feedback FOREIGN KEY(feedback_id) REFERENCES site_feedback(id) ON DELETE CASCADE,
    CONSTRAINT fk_feedback_message_user FOREIGN KEY(user_id) REFERENCES app_user(id),
    CONSTRAINT ck_feedback_message_role CHECK(author_role IN ('USER', 'ADMIN'))
);
CREATE INDEX ix_feedback_message_timeline ON site_feedback_message(feedback_id, id);
