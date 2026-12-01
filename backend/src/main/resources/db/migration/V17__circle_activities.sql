CREATE TABLE circle_activity (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    circle_id BIGINT NOT NULL,
    creator_id BIGINT NOT NULL,
    title VARCHAR(80) NOT NULL,
    description VARCHAR(2000) NOT NULL DEFAULT '',
    starts_at TIMESTAMP NOT NULL,
    ends_at TIMESTAMP NOT NULL,
    location VARCHAR(80) NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
    cancel_reason VARCHAR(300) NOT NULL DEFAULT '',
    revision BIGINT NOT NULL DEFAULT 0,
    request_key VARCHAR(36) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL,
    CONSTRAINT fk_activity_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
    CONSTRAINT fk_activity_creator FOREIGN KEY(creator_id) REFERENCES app_user(id),
    CONSTRAINT uq_activity_request UNIQUE(circle_id, creator_id, request_key),
    CONSTRAINT ck_activity_status CHECK(status IN ('PLANNED', 'COMPLETED', 'CANCELLED')),
    CONSTRAINT ck_activity_time CHECK(ends_at > starts_at),
    CONSTRAINT ck_activity_revision CHECK(revision >= 0)
);
CREATE INDEX ix_activity_circle_time ON circle_activity(circle_id, status, starts_at, id);
CREATE TABLE activity_rsvp (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    activity_id BIGINT NOT NULL,
    member_id BIGINT NOT NULL,
    response VARCHAR(20) NOT NULL,
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL,
    CONSTRAINT fk_rsvp_activity FOREIGN KEY(activity_id) REFERENCES circle_activity(id) ON DELETE CASCADE,
    CONSTRAINT fk_rsvp_member FOREIGN KEY(member_id) REFERENCES circle_member(id) ON DELETE CASCADE,
    CONSTRAINT uq_activity_member UNIQUE(activity_id, member_id),
    CONSTRAINT ck_rsvp_response CHECK(response IN ('GOING', 'TENTATIVE', 'DECLINED'))
);
CREATE INDEX ix_rsvp_activity_response ON activity_rsvp(activity_id, response, member_id);
COMMENT ON TABLE circle_activity IS '仅当前圈友可读的聚会和出游活动，独立于评论通知互动编号';
COMMENT ON TABLE activity_rsvp IS '绑定当前成员关系的活动报名，退圈时移除且不会随重入恢复';
COMMENT ON COLUMN circle_activity.starts_at IS '活动开始时间，UTC，界面按北京时间展示';
COMMENT ON COLUMN circle_activity.ends_at IS '活动预计结束时间，UTC';
COMMENT ON COLUMN circle_activity.request_hash IS '初次创建内容散列，防止复用幂等键造成重复或歧义';
