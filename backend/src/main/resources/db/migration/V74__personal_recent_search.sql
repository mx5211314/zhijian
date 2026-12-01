CREATE TABLE personal_recent_search (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  keyword VARCHAR(100) NOT NULL,
  CONSTRAINT fk_recent_search_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE INDEX ix_recent_search_user_id ON personal_recent_search(user_id, id);
