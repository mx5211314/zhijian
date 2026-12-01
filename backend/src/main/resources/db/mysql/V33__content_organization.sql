CREATE TABLE bookmark_folder (
    id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '个人收藏夹主键',
    user_id BIGINT NOT NULL COMMENT '收藏夹所有者',
    name VARCHAR(40) NOT NULL COMMENT '收藏夹名称',
    created_at TIMESTAMP(6) NOT NULL COMMENT '创建时间，UTC',
    CONSTRAINT fk_bookmark_folder_user FOREIGN KEY(user_id) REFERENCES app_user(id),
    CONSTRAINT uq_bookmark_folder_name UNIQUE(user_id, name)
) COMMENT = '个人收藏夹，不授予额外内容权限';
ALTER TABLE bookmark ADD COLUMN folder_id BIGINT COMMENT '所属个人收藏夹，空为默认收藏';
ALTER TABLE bookmark ADD CONSTRAINT fk_bookmark_folder FOREIGN KEY(folder_id) REFERENCES bookmark_folder(id) ON DELETE SET NULL;
CREATE INDEX ix_bookmark_user_folder ON bookmark(user_id, folder_id, id);
ALTER TABLE media_asset ADD COLUMN caption VARCHAR(300) NOT NULL DEFAULT '' COMMENT '照片说明';
ALTER TABLE media_asset ADD COLUMN sort_index INT NOT NULL DEFAULT 0 COMMENT '主记录或补充内的照片顺序';
CREATE INDEX ix_media_post_order ON media_asset(post_id, contribution_id, sort_index);
