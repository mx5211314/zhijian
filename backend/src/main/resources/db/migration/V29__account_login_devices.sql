CREATE TABLE account_login_device (
  id VARCHAR(36) PRIMARY KEY,
  user_id BIGINT NOT NULL,
  session_hash VARCHAR(64) NOT NULL,
  browser_hash VARCHAR(64) NOT NULL,
  auth_version BIGINT NOT NULL,
  device_name VARCHAR(100) NOT NULL,
  address_hint VARCHAR(80) NOT NULL,
  signed_in_at TIMESTAMP(6) NOT NULL,
  last_active_at TIMESTAMP(6) NOT NULL,
  expires_at TIMESTAMP(6) NOT NULL,
  revoked_at TIMESTAMP(6),
  CONSTRAINT fk_login_device_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT ux_login_device_session UNIQUE(session_hash)
);
CREATE INDEX ix_login_device_user ON account_login_device(user_id, auth_version, revoked_at, expires_at);
CREATE INDEX ix_login_device_browser ON account_login_device(user_id, browser_hash, last_active_at);
CREATE TABLE account_security_event (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  kind VARCHAR(40) NOT NULL,
  body VARCHAR(500) NOT NULL,
  device_name VARCHAR(100) NOT NULL,
  address_hint VARCHAR(80) NOT NULL,
  alert BOOLEAN NOT NULL,
  created_at TIMESTAMP(6) NOT NULL,
  read_at TIMESTAMP(6),
  CONSTRAINT fk_security_event_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
);
CREATE INDEX ix_security_event_user ON account_security_event(user_id, id);
CREATE INDEX ix_security_event_unread ON account_security_event(user_id, alert, read_at, created_at);
COMMENT ON TABLE account_login_device IS '账号登录设备，仅保存会话与浏览器令牌散列和脱敏网络信息';
COMMENT ON TABLE account_security_event IS '本人账号安全操作记录及站内安全提醒';
