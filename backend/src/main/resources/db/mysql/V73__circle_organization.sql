ALTER TABLE circle_member ADD COLUMN sort_order INT NOT NULL DEFAULT 0 COMMENT '成员个人圈子顺序';
ALTER TABLE circle_member ADD COLUMN pinned BOOLEAN NOT NULL DEFAULT FALSE COMMENT '成员个人置顶';
ALTER TABLE circle_member ADD COLUMN inactivity_snoozed_until DATETIME(6) NULL COMMENT '个人长期未更新提示暂缓至 UTC';
CREATE INDEX ix_circle_member_organization ON circle_member(user_id, pinned, sort_order, circle_id);
