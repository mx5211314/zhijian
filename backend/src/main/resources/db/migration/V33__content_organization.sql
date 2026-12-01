CREATE TABLE bookmark_folder (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    name VARCHAR(40) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL,
    CONSTRAINT fk_bookmark_folder_user FOREIGN KEY(user_id) REFERENCES app_user(id),
    CONSTRAINT uq_bookmark_folder_name UNIQUE(user_id, name)
);
ALTER TABLE bookmark ADD COLUMN folder_id BIGINT;
ALTER TABLE bookmark ADD CONSTRAINT fk_bookmark_folder FOREIGN KEY(folder_id) REFERENCES bookmark_folder(id) ON DELETE SET NULL;
CREATE INDEX ix_bookmark_user_folder ON bookmark(user_id, folder_id, id);
ALTER TABLE media_asset ADD COLUMN caption VARCHAR(300) NOT NULL DEFAULT '';
ALTER TABLE media_asset ADD COLUMN sort_index INT NOT NULL DEFAULT 0;
CREATE INDEX ix_media_post_order ON media_asset(post_id, contribution_id, sort_index);
