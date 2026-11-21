-- 账号认证版本用于使修改密码前的全部登录立即失效。
ALTER TABLE app_user ADD COLUMN auth_version BIGINT NOT NULL DEFAULT 0 COMMENT '账号认证版本，递增后旧 Session 立即失效';
ALTER TABLE app_user ADD COLUMN password_changed_at TIMESTAMP(6) NULL COMMENT '最近修改密码的时间，UTC';
CREATE TABLE account_recovery_code (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '恢复码记录主键',
  user_id BIGINT NOT NULL COMMENT '恢复码所属用户',
  code_hash CHAR(64) NOT NULL COMMENT '高熵恢复码的 SHA-256 散列，不保存明文',
  created_at TIMESTAMP(6) NOT NULL COMMENT '恢复码生成时间，UTC',
  used_at TIMESTAMP(6) NULL COMMENT '恢复码使用时间，为空表示尚未使用',
  CONSTRAINT fk_recovery_user FOREIGN KEY(user_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT uq_recovery_hash UNIQUE(user_id, code_hash)
) COMMENT='账号一次性恢复码，仅展示一次，散列保存';
