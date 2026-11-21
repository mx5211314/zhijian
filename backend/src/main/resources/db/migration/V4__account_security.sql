ALTER TABLE app_user ADD COLUMN auth_version BIGINT NOT NULL DEFAULT 0;
ALTER TABLE app_user ADD COLUMN password_changed_at TIMESTAMP(6) NULL;
COMMENT ON COLUMN app_user.auth_version IS '账号认证版本，递增后旧 Session 立即失效';
COMMENT ON COLUMN app_user.password_changed_at IS '最近修改密码的时间，UTC';
CREATE TABLE account_recovery_code (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  code_hash CHAR(64) NOT NULL,
  created_at TIMESTAMP(6) NOT NULL,
  used_at TIMESTAMP(6) NULL,
  CONSTRAINT fk_recovery_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT uq_recovery_hash UNIQUE(user_id, code_hash)
);
COMMENT ON TABLE account_recovery_code IS '账号一次性恢复码，仅展示一次，散列保存';
COMMENT ON COLUMN account_recovery_code.id IS '恢复码记录主键';
COMMENT ON COLUMN account_recovery_code.user_id IS '恢复码所属用户';
COMMENT ON COLUMN account_recovery_code.code_hash IS '高熵恢复码的 SHA-256 散列，不保存明文';
COMMENT ON COLUMN account_recovery_code.created_at IS '恢复码生成时间，UTC';
COMMENT ON COLUMN account_recovery_code.used_at IS '恢复码使用时间，为空表示尚未使用';
