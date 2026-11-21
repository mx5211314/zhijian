-- 公告只对圈内成员展示，管理员可维护，不改变圈子可见范围。
ALTER TABLE circle ADD COLUMN announcement VARCHAR(2000) NOT NULL DEFAULT '' COMMENT '圈内公告，仅圈主和管理员维护，纯文本展示';
ALTER TABLE circle_member MODIFY role VARCHAR(20) NOT NULL COMMENT '成员角色：OWNER 圈主、ADMIN 管理员、MEMBER 普通成员';
ALTER TABLE circle_member ADD CONSTRAINT ck_circle_member_role CHECK (role IN ('OWNER','ADMIN','MEMBER'));
