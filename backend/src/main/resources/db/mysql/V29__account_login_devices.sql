CREATE TABLE account_login_device (
  id VARCHAR(36) PRIMARY KEY COMMENT '展示给本人用于管理的随机设备标识，不是会话凭证',
  user_id BIGINT NOT NULL COMMENT '所属账号',
  session_hash VARCHAR(64) NOT NULL COMMENT 'Session ID 的 SHA-256，不保存登录凭证',
  browser_hash VARCHAR(64) NOT NULL COMMENT '浏览器识别令牌的 SHA-256',
  auth_version BIGINT NOT NULL COMMENT '登记时的账号认证版本',
  device_name VARCHAR(100) NOT NULL COMMENT '从系统和浏览器识别的辅助名称',
  address_hint VARCHAR(80) NOT NULL COMMENT '脱敏网络地址，不信任客户端转发头',
  signed_in_at TIMESTAMP(6) NOT NULL COMMENT '本次登录时间，UTC',
  last_active_at TIMESTAMP(6) NOT NULL COMMENT '最近活动时间，UTC，最多每三十秒更新一次',
  expires_at TIMESTAMP(6) NOT NULL COMMENT '会话到期时间，UTC',
  revoked_at TIMESTAMP(6) NULL COMMENT '退出或撤销时间，UTC',
  CONSTRAINT fk_login_device_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT ux_login_device_session UNIQUE(session_hash)
) COMMENT='账号登录设备，仅保存会话与浏览器令牌散列和脱敏网络信息';
CREATE INDEX ix_login_device_user ON account_login_device(user_id, auth_version, revoked_at, expires_at);
CREATE INDEX ix_login_device_browser ON account_login_device(user_id, browser_hash, last_active_at);
CREATE TABLE account_security_event (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '安全记录游标',
  user_id BIGINT NOT NULL COMMENT '所属账号',
  kind VARCHAR(40) NOT NULL COMMENT '成功操作类型',
  body VARCHAR(500) NOT NULL COMMENT '不含密码、验证码、恢复码或完整邮箱的说明',
  device_name VARCHAR(100) NOT NULL COMMENT '操作设备名称',
  address_hint VARCHAR(80) NOT NULL COMMENT '脱敏网络地址',
  alert BOOLEAN NOT NULL COMMENT '是否作为安全提醒',
  created_at TIMESTAMP(6) NOT NULL COMMENT '操作时间，UTC',
  read_at TIMESTAMP(6) NULL COMMENT '已读时间，UTC',
  CONSTRAINT fk_security_event_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE
) COMMENT='本人账号安全操作记录及站内安全提醒';
CREATE INDEX ix_security_event_user ON account_security_event(user_id, id);
CREATE INDEX ix_security_event_unread ON account_security_event(user_id, alert, read_at, created_at);
