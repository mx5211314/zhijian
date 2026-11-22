ALTER TABLE app_user ADD COLUMN avatar_media_id VARCHAR(36);
ALTER TABLE media_asset ADD COLUMN avatar_user_id BIGINT;
ALTER TABLE media_asset ADD CONSTRAINT fk_media_avatar_user FOREIGN KEY (avatar_user_id) REFERENCES app_user(id);
CREATE UNIQUE INDEX ux_media_avatar_user ON media_asset(avatar_user_id);
CREATE UNIQUE INDEX ux_user_avatar_media ON app_user(avatar_media_id);
ALTER TABLE app_user ADD CONSTRAINT fk_user_avatar_media FOREIGN KEY (avatar_media_id) REFERENCES media_asset(id);
ALTER TABLE media_asset ADD CONSTRAINT ck_media_avatar_exclusive CHECK (avatar_user_id IS NULL OR (avatar_user_id = owner_id AND post_id IS NULL AND contribution_id IS NULL AND cover_circle_id IS NULL));
COMMENT ON COLUMN app_user.avatar_media_id IS '当前私有照片头像，不对公开分享暴露';
COMMENT ON COLUMN media_asset.avatar_user_id IS '头像独占本人账号，不能绑定记录草稿封面';
