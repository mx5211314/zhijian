-- 保留 H2 中已有的微秒时间精度，避免换库时丢失排序和审计时间。
ALTER TABLE app_user MODIFY created_at TIMESTAMP(6) NOT NULL;
ALTER TABLE circle MODIFY created_at TIMESTAMP(6) NOT NULL;
ALTER TABLE circle_member MODIFY joined_at TIMESTAMP(6) NOT NULL;
ALTER TABLE circle_invite MODIFY expires_at TIMESTAMP(6) NOT NULL;
ALTER TABLE post MODIFY created_at TIMESTAMP(6) NOT NULL, MODIFY updated_at TIMESTAMP(6) NOT NULL;
ALTER TABLE contribution MODIFY created_at TIMESTAMP(6) NOT NULL;
ALTER TABLE media_asset MODIFY created_at TIMESTAMP(6) NOT NULL;
ALTER TABLE comment_entry MODIFY created_at TIMESTAMP(6) NOT NULL;
ALTER TABLE post_reaction MODIFY created_at TIMESTAMP(6) NOT NULL;
ALTER TABLE bookmark MODIFY created_at TIMESTAMP(6) NOT NULL;
ALTER TABLE notification_entry MODIFY read_at TIMESTAMP(6) NULL, MODIFY created_at TIMESTAMP(6) NOT NULL;
