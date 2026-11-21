-- 圈子管理：管理员角色、归档状态和恢复时间。
ALTER TABLE circle ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '圈子状态：ACTIVE 正常、ARCHIVED 已归档';
ALTER TABLE circle ADD COLUMN archived_at TIMESTAMP(6) NULL COMMENT '圈子归档时间，UTC；正常圈子为空';
ALTER TABLE circle ADD CONSTRAINT ck_circle_status CHECK (status IN ('ACTIVE','ARCHIVED'));
