CREATE TABLE account_auth_factor (
  user_id BIGINT PRIMARY KEY,
  user_handle VARCHAR(64) NOT NULL UNIQUE,
  totp_secret TEXT,
  totp_last_step BIGINT NOT NULL DEFAULT -1,
  totp_enabled_at TIMESTAMP(6),
  CONSTRAINT fk_auth_factor_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE TABLE account_passkey (
  id VARCHAR(36) PRIMARY KEY,
  user_id BIGINT NOT NULL,
  credential_hash VARCHAR(64) NOT NULL UNIQUE,
  credential_id VARCHAR(2048) NOT NULL,
  public_key_cose TEXT NOT NULL,
  signature_count BIGINT NOT NULL,
  name VARCHAR(60) NOT NULL,
  created_at TIMESTAMP(6) NOT NULL,
  last_used_at TIMESTAMP(6),
  CONSTRAINT fk_passkey_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE INDEX ix_passkey_user ON account_passkey(user_id);
CREATE TABLE account_trusted_device (
  id VARCHAR(36) PRIMARY KEY,
  user_id BIGINT NOT NULL,
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  browser_hash VARCHAR(64) NOT NULL,
  auth_version BIGINT NOT NULL,
  device_name VARCHAR(100) NOT NULL,
  created_at TIMESTAMP(6) NOT NULL,
  expires_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_trusted_device_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE INDEX ix_trusted_device_user ON account_trusted_device(user_id, auth_version, expires_at);
COMMENT ON TABLE account_auth_factor IS '账号私有认证因子，验证器密钥加密保存';
COMMENT ON TABLE account_passkey IS 'WebAuthn 凭据，仅保存公钥';
COMMENT ON TABLE account_trusted_device IS '双因素验证后的限期信任，只保存令牌散列';
