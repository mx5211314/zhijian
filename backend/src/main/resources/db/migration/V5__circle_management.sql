ALTER TABLE circle ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE circle ADD COLUMN archived_at TIMESTAMP(6) NULL;
ALTER TABLE circle ADD CONSTRAINT ck_circle_status CHECK (status IN ('ACTIVE','ARCHIVED'));
COMMENT ON COLUMN circle.status IS '圈子状态：ACTIVE 正常、ARCHIVED 已归档';
COMMENT ON COLUMN circle.archived_at IS '圈子归档时间，UTC；正常圈子为空';
