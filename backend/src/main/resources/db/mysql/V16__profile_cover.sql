ALTER TABLE app_user ADD COLUMN profile_cover_media_id VARCHAR(36) NULL COMMENT '本人和符合共同圈子条件的朋友可读的空间封面';
ALTER TABLE app_user ADD COLUMN profile_cover_position INT NOT NULL DEFAULT 50 COMMENT '个人封面纵向焦点，0到100';
ALTER TABLE app_user ADD CONSTRAINT ck_profile_cover_position CHECK (profile_cover_position BETWEEN 0 AND 100);
ALTER TABLE media_asset ADD COLUMN profile_cover_user_id BIGINT NULL COMMENT '独占个人封面，不能绑定其他内容';
ALTER TABLE media_asset ADD CONSTRAINT fk_media_profile_cover_user FOREIGN KEY(profile_cover_user_id) REFERENCES app_user(id);
CREATE UNIQUE INDEX ux_media_profile_cover_user ON media_asset(profile_cover_user_id);
CREATE UNIQUE INDEX ux_user_profile_cover_media ON app_user(profile_cover_media_id);
ALTER TABLE app_user ADD CONSTRAINT fk_user_profile_cover_media FOREIGN KEY(profile_cover_media_id) REFERENCES media_asset(id);
ALTER TABLE media_asset ADD CONSTRAINT ck_media_profile_cover_exclusive CHECK (profile_cover_user_id IS NULL OR (profile_cover_user_id = owner_id AND post_id IS NULL AND contribution_id IS NULL AND cover_circle_id IS NULL AND avatar_user_id IS NULL));
