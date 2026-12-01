ALTER TABLE app_user ADD COLUMN email_address VARCHAR(254);
ALTER TABLE app_user ADD COLUMN email_verified_at TIMESTAMP;
CREATE UNIQUE INDEX ux_user_verified_email ON app_user(email_address);
CREATE TABLE account_email_challenge (
  id VARCHAR(36) PRIMARY KEY,
  user_id BIGINT NOT NULL,
  purpose VARCHAR(10) NOT NULL,
  email_address VARCHAR(254) NOT NULL,
  code_hash VARCHAR(100) NOT NULL,
  auth_version BIGINT NOT NULL,
  failures INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP,
  CONSTRAINT fk_email_challenge_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT ck_email_challenge_purpose CHECK (purpose IN ('BIND', 'RESET')),
  CONSTRAINT ck_email_challenge_failures CHECK (failures BETWEEN 0 AND 5)
);
CREATE INDEX ix_email_challenge_user ON account_email_challenge(user_id, purpose, created_at);
COMMENT ON COLUMN app_user.email_address IS '仅账号安全使用的已验证邮箱，不进入共享用户投影';
COMMENT ON COLUMN app_user.email_verified_at IS '邮箱验证成功时间，UTC';
COMMENT ON TABLE account_email_challenge IS '一次性邮箱验证与找回挑战，只保存验证码散列';
