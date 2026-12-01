ALTER TABLE app_user ADD COLUMN email_address VARCHAR(254) NULL COMMENT '仅账号安全使用的已验证邮箱，不进入共享用户投影';
ALTER TABLE app_user ADD COLUMN email_verified_at TIMESTAMP(6) NULL COMMENT '邮箱验证成功时间，UTC';
CREATE UNIQUE INDEX ux_user_verified_email ON app_user(email_address);
CREATE TABLE account_email_challenge (
  id VARCHAR(36) PRIMARY KEY COMMENT '随机挑战标识',
  user_id BIGINT NOT NULL COMMENT '挑战所属账号',
  purpose VARCHAR(10) NOT NULL COMMENT 'BIND绑定或RESET找回，不可混用',
  email_address VARCHAR(254) NOT NULL COMMENT '本次目标邮箱',
  code_hash VARCHAR(100) NOT NULL COMMENT 'BCrypt验证码散列，不保存明文',
  auth_version BIGINT NOT NULL COMMENT '申请时的认证版本',
  failures INT NOT NULL DEFAULT 0 COMMENT '错误次数，最多五次',
  created_at TIMESTAMP(6) NOT NULL COMMENT '申请时间，UTC',
  expires_at TIMESTAMP(6) NOT NULL COMMENT '验证码截止时间，UTC',
  used_at TIMESTAMP(6) NULL COMMENT '消费或作废时间，UTC',
  CONSTRAINT fk_email_challenge_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT ck_email_challenge_purpose CHECK (purpose IN ('BIND', 'RESET')),
  CONSTRAINT ck_email_challenge_failures CHECK (failures BETWEEN 0 AND 5)
) COMMENT='一次性邮箱验证与找回挑战，只保存验证码散列';
CREATE INDEX ix_email_challenge_user ON account_email_challenge(user_id, purpose, created_at);
