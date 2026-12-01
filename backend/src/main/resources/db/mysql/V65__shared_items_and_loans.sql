-- 圈内物品、借用与不可覆盖的交接；日期按北京时间日历，事件时间为 UTC。
CREATE TABLE shared_item (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, circle_id BIGINT NOT NULL, owner_id BIGINT NOT NULL, custodian_id BIGINT NOT NULL,
 name VARCHAR(80) NOT NULL, description VARCHAR(2000) NOT NULL, revision BIGINT NOT NULL DEFAULT 0, deleted BOOLEAN NOT NULL DEFAULT FALSE,
 request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL, created_at DATETIME(6) NOT NULL, updated_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_shared_item_circle FOREIGN KEY(circle_id) REFERENCES circle(id) ON DELETE CASCADE,
 CONSTRAINT fk_shared_item_owner FOREIGN KEY(owner_id) REFERENCES app_user(id),
 CONSTRAINT fk_shared_item_custodian FOREIGN KEY(custodian_id) REFERENCES app_user(id),
 CONSTRAINT uq_shared_item_request UNIQUE(circle_id, owner_id, request_key)
);
CREATE INDEX ix_shared_item_circle ON shared_item(circle_id, deleted, id);
CREATE TABLE shared_item_loan (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, item_id BIGINT NOT NULL, borrower_id BIGINT NOT NULL,
 starts_on DATE NOT NULL, due_on DATE NOT NULL, note VARCHAR(1000) NOT NULL, status VARCHAR(20) NOT NULL, revision BIGINT NOT NULL DEFAULT 0,
 request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL, created_at DATETIME(6) NOT NULL, updated_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_shared_loan_item FOREIGN KEY(item_id) REFERENCES shared_item(id) ON DELETE CASCADE,
 CONSTRAINT fk_shared_loan_borrower FOREIGN KEY(borrower_id) REFERENCES app_user(id),
 CONSTRAINT uq_shared_loan_request UNIQUE(item_id, borrower_id, request_key)
);
CREATE INDEX ix_shared_loan_item ON shared_item_loan(item_id, status, id);
CREATE INDEX ix_shared_loan_due ON shared_item_loan(status, due_on, id);
CREATE INDEX ix_shared_loan_borrower ON shared_item_loan(borrower_id, status, id);
CREATE TABLE shared_item_handover (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, loan_id BIGINT NOT NULL, actor_id BIGINT NOT NULL, kind VARCHAR(20) NOT NULL, note VARCHAR(1000) NOT NULL,
 previous_due_on DATE, due_on DATE, request_key VARCHAR(36) NOT NULL, request_hash VARCHAR(64) NOT NULL, created_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_shared_handover_loan FOREIGN KEY(loan_id) REFERENCES shared_item_loan(id) ON DELETE CASCADE,
 CONSTRAINT fk_shared_handover_actor FOREIGN KEY(actor_id) REFERENCES app_user(id),
 CONSTRAINT uq_shared_handover_request UNIQUE(loan_id, request_key)
);
CREATE TABLE shared_item_photo (
 id VARCHAR(36) PRIMARY KEY, item_id BIGINT NOT NULL, handover_id BIGINT, uploader_id BIGINT NOT NULL, storage_key VARCHAR(44) NOT NULL,
 content_type VARCHAR(30) NOT NULL, file_size BIGINT NOT NULL, width INT NOT NULL, height INT NOT NULL, sort_index INT NOT NULL, created_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_shared_photo_item FOREIGN KEY(item_id) REFERENCES shared_item(id) ON DELETE CASCADE,
 CONSTRAINT fk_shared_photo_handover FOREIGN KEY(handover_id) REFERENCES shared_item_handover(id) ON DELETE CASCADE,
 CONSTRAINT fk_shared_photo_uploader FOREIGN KEY(uploader_id) REFERENCES app_user(id)
);
CREATE INDEX ix_shared_photo_item ON shared_item_photo(item_id, handover_id, sort_index);
CREATE INDEX ix_shared_photo_uploader ON shared_item_photo(uploader_id);
CREATE TABLE shared_item_notice (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, loan_id BIGINT NOT NULL, recipient_id BIGINT NOT NULL, kind VARCHAR(20) NOT NULL,
 event_key VARCHAR(100) NOT NULL, due_on DATE, read_at DATETIME(6), created_at DATETIME(6) NOT NULL,
 CONSTRAINT fk_shared_notice_loan FOREIGN KEY(loan_id) REFERENCES shared_item_loan(id) ON DELETE CASCADE,
 CONSTRAINT fk_shared_notice_user FOREIGN KEY(recipient_id) REFERENCES app_user(id) ON DELETE CASCADE,
 CONSTRAINT uq_shared_notice_event UNIQUE(loan_id, recipient_id, event_key)
);
CREATE INDEX ix_shared_notice_recipient ON shared_item_notice(recipient_id, id);
