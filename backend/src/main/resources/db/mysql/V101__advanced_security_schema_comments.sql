ALTER TABLE account_auth_factor COMMENT = '账号私有认证因子，验证器密钥加密保存';
ALTER TABLE account_auth_factor MODIFY COLUMN user_id BIGINT NOT NULL COMMENT '认证因子所属用户主键';
ALTER TABLE account_auth_factor MODIFY COLUMN user_handle VARCHAR(64) NOT NULL COMMENT 'WebAuthn 不可枚举的随机用户标识';
ALTER TABLE account_auth_factor MODIFY COLUMN totp_secret TEXT NULL COMMENT 'AES-GCM 加密的验证器密钥';
ALTER TABLE account_auth_factor MODIFY COLUMN totp_last_step BIGINT NOT NULL DEFAULT -1 COMMENT '最近一次成功消费的验证器时间步，防止验证码重放';
ALTER TABLE account_auth_factor MODIFY COLUMN totp_enabled_at TIMESTAMP(6) NULL COMMENT '验证器启用时间，UTC';

ALTER TABLE account_passkey COMMENT = 'WebAuthn 凭据，仅保存公钥材料';
ALTER TABLE account_passkey MODIFY COLUMN id VARCHAR(36) NOT NULL COMMENT '账号 Passkey 记录主键';
ALTER TABLE account_passkey MODIFY COLUMN user_id BIGINT NOT NULL COMMENT '凭据所属用户主键';
ALTER TABLE account_passkey MODIFY COLUMN credential_hash VARCHAR(64) NOT NULL COMMENT 'WebAuthn 凭据标识的 SHA-256 散列';
ALTER TABLE account_passkey MODIFY COLUMN credential_id VARCHAR(2048) NOT NULL COMMENT 'WebAuthn 公共凭据标识，不是私钥';
ALTER TABLE account_passkey MODIFY COLUMN public_key_cose TEXT NOT NULL COMMENT 'WebAuthn 注册的公开 COSE 公钥';
ALTER TABLE account_passkey MODIFY COLUMN signature_count BIGINT NOT NULL COMMENT '验证器签名计数器';
ALTER TABLE account_passkey MODIFY COLUMN name VARCHAR(60) NOT NULL COMMENT '用户设置的设备显示名称';
ALTER TABLE account_passkey MODIFY COLUMN created_at TIMESTAMP(6) NOT NULL COMMENT '凭据创建时间，UTC';
ALTER TABLE account_passkey MODIFY COLUMN last_used_at TIMESTAMP(6) NULL COMMENT '最近一次成功登录时间，UTC';

ALTER TABLE account_trusted_device COMMENT = '双因素验证后的限期设备信任，仅保存令牌散列';
ALTER TABLE account_trusted_device MODIFY COLUMN id VARCHAR(36) NOT NULL COMMENT '本人可撤销的信任设备记录主键';
ALTER TABLE account_trusted_device MODIFY COLUMN user_id BIGINT NOT NULL COMMENT '信任记录所属用户主键';
ALTER TABLE account_trusted_device MODIFY COLUMN token_hash VARCHAR(64) NOT NULL COMMENT '独立 HttpOnly 信任令牌的 SHA-256 散列';
ALTER TABLE account_trusted_device MODIFY COLUMN browser_hash VARCHAR(64) NOT NULL COMMENT '浏览器识别令牌的 SHA-256 散列';
ALTER TABLE account_trusted_device MODIFY COLUMN auth_version BIGINT NOT NULL COMMENT '创建时的账号认证版本';
ALTER TABLE account_trusted_device MODIFY COLUMN device_name VARCHAR(100) NOT NULL COMMENT '信任设备显示名称';
ALTER TABLE account_trusted_device MODIFY COLUMN created_at TIMESTAMP(6) NOT NULL COMMENT '信任建立时间，UTC';
ALTER TABLE account_trusted_device MODIFY COLUMN expires_at TIMESTAMP(6) NOT NULL COMMENT '信任失效时间，UTC';
