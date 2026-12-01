ALTER TABLE circle_member ADD COLUMN sort_order INT NOT NULL DEFAULT 0;
ALTER TABLE circle_member ADD COLUMN pinned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE circle_member ADD COLUMN inactivity_snoozed_until TIMESTAMP(6) NULL;
CREATE INDEX ix_circle_member_organization ON circle_member(user_id, pinned, sort_order, circle_id);
