COMMENT ON TABLE account_auth_factor IS '账号私有认证因子，验证器密钥加密保存';
COMMENT ON COLUMN account_auth_factor.user_id IS '认证因子所属用户主键';
COMMENT ON COLUMN account_auth_factor.user_handle IS 'WebAuthn 不可枚举的随机用户标识';
COMMENT ON COLUMN account_auth_factor.totp_secret IS 'AES-GCM 加密的验证器密钥';
COMMENT ON COLUMN account_auth_factor.totp_last_step IS '最近一次成功消费的验证器时间步，防止验证码重放';
COMMENT ON COLUMN account_auth_factor.totp_enabled_at IS '验证器启用时间，UTC';

COMMENT ON TABLE account_passkey IS 'WebAuthn 凭据，仅保存公钥材料';
COMMENT ON COLUMN account_passkey.id IS '账号 Passkey 记录主键';
COMMENT ON COLUMN account_passkey.user_id IS '凭据所属用户主键';
COMMENT ON COLUMN account_passkey.credential_hash IS 'WebAuthn 凭据标识的 SHA-256 散列';
COMMENT ON COLUMN account_passkey.credential_id IS 'WebAuthn 公共凭据标识，不是私钥';
COMMENT ON COLUMN account_passkey.public_key_cose IS 'WebAuthn 注册的公开 COSE 公钥';
COMMENT ON COLUMN account_passkey.signature_count IS '验证器签名计数器';
COMMENT ON COLUMN account_passkey.name IS '用户设置的设备显示名称';
COMMENT ON COLUMN account_passkey.created_at IS '凭据创建时间，UTC';
COMMENT ON COLUMN account_passkey.last_used_at IS '最近一次成功登录时间，UTC';

COMMENT ON TABLE account_trusted_device IS '双因素验证后的限期设备信任，仅保存令牌散列';
COMMENT ON COLUMN account_trusted_device.id IS '本人可撤销的信任设备记录主键';
COMMENT ON COLUMN account_trusted_device.user_id IS '信任记录所属用户主键';
COMMENT ON COLUMN account_trusted_device.token_hash IS '独立 HttpOnly 信任令牌的 SHA-256 散列';
COMMENT ON COLUMN account_trusted_device.browser_hash IS '浏览器识别令牌的 SHA-256 散列';
COMMENT ON COLUMN account_trusted_device.auth_version IS '创建时的账号认证版本';
COMMENT ON COLUMN account_trusted_device.device_name IS '信任设备显示名称';
COMMENT ON COLUMN account_trusted_device.created_at IS '信任建立时间，UTC';
COMMENT ON COLUMN account_trusted_device.expires_at IS '信任失效时间，UTC';
