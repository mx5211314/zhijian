CREATE TABLE memory_book (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, owner_id BIGINT NOT NULL, circle_id BIGINT NULL,
 kind VARCHAR(16) NOT NULL, title VARCHAR(100) NOT NULL, description VARCHAR(2000) NOT NULL DEFAULT '',
 from_date DATE NULL, to_date DATE NULL, cover_media_id VARCHAR(36) NULL,
 status VARCHAR(16) NOT NULL DEFAULT 'DRAFT', revision BIGINT NOT NULL DEFAULT 0,
 created_at TIMESTAMP NOT NULL, updated_at TIMESTAMP NOT NULL,
 CONSTRAINT fk_mb_owner FOREIGN KEY(owner_id) REFERENCES app_user(id),
 CONSTRAINT fk_mb_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE,
 CONSTRAINT ck_mb_kind CHECK(kind IN ('MONTHLY','YEARLY','TOPIC')),
 CONSTRAINT ck_mb_status CHECK(status IN ('DRAFT','SAVED','SHARED'))
);
CREATE INDEX ix_mb_owner ON memory_book(owner_id,id);
CREATE INDEX ix_mb_circle ON memory_book(circle_id,status,id);
CREATE TABLE memory_book_entry (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, book_id BIGINT NOT NULL, post_id BIGINT NOT NULL,
 source_revision BIGINT NOT NULL, title VARCHAR(100) NOT NULL, body TEXT NOT NULL,
 chapter VARCHAR(100) NOT NULL DEFAULT '', media_ids VARCHAR(500) NOT NULL DEFAULT '[]', sort_order INT NOT NULL,
 CONSTRAINT fk_mbe_book FOREIGN KEY(book_id) REFERENCES memory_book(id) ON DELETE CASCADE,
 CONSTRAINT fk_mbe_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
 CONSTRAINT uq_mbe_source UNIQUE(book_id,post_id)
);
CREATE TABLE memory_book_invitation (
 book_id BIGINT NOT NULL, user_id BIGINT NOT NULL, created_at TIMESTAMP NOT NULL,
 PRIMARY KEY(book_id,user_id),
 CONSTRAINT fk_mbi_book FOREIGN KEY(book_id) REFERENCES memory_book(id) ON DELETE CASCADE,
 CONSTRAINT fk_mbi_user FOREIGN KEY(user_id) REFERENCES app_user(id)
);
CREATE TABLE memory_book_submission (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, book_id BIGINT NOT NULL, post_id BIGINT NOT NULL,
 author_id BIGINT NOT NULL, source_revision BIGINT NOT NULL, status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
 entry_id BIGINT NULL, created_at TIMESTAMP NOT NULL,
 CONSTRAINT fk_mbs_book FOREIGN KEY(book_id) REFERENCES memory_book(id) ON DELETE CASCADE,
 CONSTRAINT fk_mbs_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE,
 CONSTRAINT fk_mbs_author FOREIGN KEY(author_id) REFERENCES app_user(id),
 CONSTRAINT fk_mbs_entry FOREIGN KEY(entry_id) REFERENCES memory_book_entry(id) ON DELETE SET NULL,
 CONSTRAINT uq_mbs_source UNIQUE(book_id,post_id),
 CONSTRAINT ck_mbs_status CHECK(status IN ('PENDING','ACCEPTED','REJECTED','WITHDRAWN'))
);
CREATE TABLE personal_export_consent (
 contribution_id BIGINT PRIMARY KEY, grantee_id BIGINT NOT NULL, source_revision BIGINT NOT NULL,
 granted_at TIMESTAMP NOT NULL,
 CONSTRAINT fk_pec_source FOREIGN KEY(contribution_id) REFERENCES contribution(id) ON DELETE CASCADE,
 CONSTRAINT fk_pec_grantee FOREIGN KEY(grantee_id) REFERENCES app_user(id)
);
