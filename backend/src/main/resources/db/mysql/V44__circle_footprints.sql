-- 足迹独立追加在现有迁移之后，兼容已应用 V40 及后续版本的数据库。
CREATE TABLE circle_footprint (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, circle_id BIGINT NOT NULL, creator_id BIGINT NOT NULL,
 title VARCHAR(100) NOT NULL, story VARCHAR(2000) NOT NULL DEFAULT '', label VARCHAR(120) NOT NULL,
 precision_level VARCHAR(8) NOT NULL, latitude DECIMAL(8,5) NOT NULL, longitude DECIMAL(9,5) NOT NULL,
 occurred_on DATE NULL, post_id BIGINT NULL, activity_id BIGINT NULL,
 revision BIGINT NOT NULL DEFAULT 0, request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL,
 created_at DATETIME(6) NOT NULL, updated_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_footprint_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
 CONSTRAINT fk_footprint_creator FOREIGN KEY(creator_id) REFERENCES app_user(id),
 CONSTRAINT uq_footprint_request UNIQUE(circle_id, creator_id, request_key),
 CONSTRAINT ck_footprint_precision CHECK(precision_level IN ('CITY','AREA','PLACE')),
 CONSTRAINT ck_footprint_latitude CHECK(latitude BETWEEN -90 AND 90),
 CONSTRAINT ck_footprint_longitude CHECK(longitude BETWEEN -180 AND 180)
);
CREATE INDEX ix_footprint_circle ON circle_footprint(circle_id, occurred_on, id);
CREATE INDEX ix_footprint_post ON circle_footprint(post_id);
CREATE INDEX ix_footprint_activity ON circle_footprint(activity_id);
CREATE TABLE circle_footprint_route (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, circle_id BIGINT NOT NULL, creator_id BIGINT NOT NULL,
 title VARCHAR(100) NOT NULL, description VARCHAR(2000) NOT NULL DEFAULT '', revision BIGINT NOT NULL DEFAULT 0,
 request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL, created_at DATETIME(6) NOT NULL, updated_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_froute_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
 CONSTRAINT fk_froute_creator FOREIGN KEY(creator_id) REFERENCES app_user(id),
 CONSTRAINT uq_froute_request UNIQUE(circle_id, creator_id, request_key)
);
CREATE INDEX ix_froute_circle ON circle_footprint_route(circle_id, id);
CREATE TABLE circle_footprint_route_stop (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, route_id BIGINT NOT NULL, footprint_id BIGINT NOT NULL, position INT NOT NULL,
 CONSTRAINT fk_fstop_route FOREIGN KEY(route_id) REFERENCES circle_footprint_route(id) ON DELETE CASCADE,
 CONSTRAINT fk_fstop_footprint FOREIGN KEY(footprint_id) REFERENCES circle_footprint(id) ON DELETE CASCADE,
 CONSTRAINT uq_fstop_position UNIQUE(route_id, position),
 CONSTRAINT uq_fstop_footprint UNIQUE(route_id, footprint_id),
 CONSTRAINT ck_fstop_position CHECK(position BETWEEN 0 AND 49)
);
CREATE INDEX ix_fstop_footprint ON circle_footprint_route_stop(footprint_id);
