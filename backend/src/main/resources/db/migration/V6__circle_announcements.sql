ALTER TABLE circle ADD COLUMN announcement VARCHAR(2000) NOT NULL DEFAULT '';
COMMENT ON COLUMN circle.announcement IS '圈内公告，仅圈主和管理员维护，纯文本展示';
COMMENT ON COLUMN circle_member.role IS '成员角色：OWNER 圈主、ADMIN 管理员、MEMBER 普通成员';
ALTER TABLE circle_member ADD CONSTRAINT ck_circle_member_role CHECK (role IN ('OWNER','ADMIN','MEMBER'));
