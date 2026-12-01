CREATE TABLE circle_join_request (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    circle_id BIGINT NOT NULL,
    invite_id BIGINT NOT NULL,
    applicant_id BIGINT NOT NULL,
    message VARCHAR(200) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    reviewer_id BIGINT,
    review_note VARCHAR(200) NOT NULL DEFAULT '',
    created_at TIMESTAMP(6) NOT NULL,
    resolved_at TIMESTAMP(6),
    result_read_at TIMESTAMP(6),
    CONSTRAINT fk_join_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE,
    CONSTRAINT fk_join_invite FOREIGN KEY(invite_id) REFERENCES circle_invite(id) ON DELETE CASCADE,
    CONSTRAINT fk_join_applicant FOREIGN KEY(applicant_id) REFERENCES app_user(id),
    CONSTRAINT fk_join_reviewer FOREIGN KEY(reviewer_id) REFERENCES app_user(id),
    CONSTRAINT ux_join_invite UNIQUE(invite_id),
    CONSTRAINT ck_join_status CHECK(status IN ('PENDING','APPROVED','REJECTED','WITHDRAWN','CANCELLED','EXPIRED'))
);
CREATE INDEX ix_join_circle_state ON circle_join_request(circle_id,status,id);
CREATE INDEX ix_join_applicant ON circle_join_request(applicant_id,id);
