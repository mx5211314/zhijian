CREATE TABLE content_write_operation (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  author_id BIGINT NOT NULL,
  request_key VARCHAR(100) NOT NULL,
  operation VARCHAR(100) NOT NULL,
  fingerprint VARCHAR(64) NOT NULL,
  result_id BIGINT NOT NULL,
  created_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_content_write_author FOREIGN KEY(author_id) REFERENCES app_user(id),
  CONSTRAINT ux_content_write_request UNIQUE(author_id, request_key)
);
COMMENT ON TABLE content_write_operation IS '离线同步与发布的事务回执，按账号隔离操作标识';
