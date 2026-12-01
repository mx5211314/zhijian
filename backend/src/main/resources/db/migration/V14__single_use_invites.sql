-- 未使用旧链接缩为一次；已经用过的旧链接撤销，不删除原成员或使用记录。
ALTER TABLE circle_invite ALTER COLUMN max_uses SET DEFAULT 1;
ALTER TABLE circle_invite ADD COLUMN used_by BIGINT;
ALTER TABLE circle_invite ADD CONSTRAINT fk_invite_used_user FOREIGN KEY (used_by) REFERENCES app_user(id);
UPDATE circle_invite SET max_uses = 1, revoked = CASE WHEN use_count > 0 THEN TRUE ELSE revoked END;
COMMENT ON COLUMN circle_invite.used_by IS '成功消费单次邀请的账号，旧链接不推测历史消费人';
