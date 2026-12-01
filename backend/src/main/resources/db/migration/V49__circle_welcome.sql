CREATE TABLE circle_welcome (
 circle_id BIGINT PRIMARY KEY, title VARCHAR(80) NOT NULL, introduction VARCHAR(3000) NOT NULL,
 relationships VARCHAR(1500) NOT NULL, conventions VARCHAR(3000) NOT NULL, revision BIGINT NOT NULL,
 updated_at TIMESTAMP NOT NULL,
 CONSTRAINT fk_welcome_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE
);
CREATE TABLE circle_welcome_feature (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, circle_id BIGINT NOT NULL, post_id BIGINT NOT NULL,
 note VARCHAR(200) NOT NULL, position_index INT NOT NULL,
 CONSTRAINT fk_welcome_feature_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE,
 CONSTRAINT uq_welcome_feature UNIQUE(circle_id, post_id)
);
CREATE INDEX ix_welcome_feature_order ON circle_welcome_feature(circle_id, position_index);
CREATE TABLE circle_introduction (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, circle_id BIGINT NOT NULL, member_id BIGINT NOT NULL,
 name VARCHAR(40) NOT NULL, relationship VARCHAR(150) NOT NULL, about VARCHAR(600) NOT NULL,
 interests VARCHAR(200) NOT NULL, published BOOLEAN NOT NULL DEFAULT FALSE,
 revision BIGINT NOT NULL, updated_at TIMESTAMP NOT NULL,
 CONSTRAINT fk_introduction_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE,
 CONSTRAINT fk_introduction_member FOREIGN KEY(member_id) REFERENCES circle_member(id) ON DELETE CASCADE,
 CONSTRAINT uq_introduction_member UNIQUE(member_id)
);
CREATE INDEX ix_introduction_circle ON circle_introduction(circle_id, published, id);
