-- 草稿照片独占关联，避免误删其他草稿共用的待发布图片。
ALTER TABLE post_draft DROP COLUMN media_ids;
CREATE TABLE draft_media (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '草稿图片关系主键',
  draft_id BIGINT NOT NULL COMMENT '所属私人草稿',
  media_id VARCHAR(36) NOT NULL COMMENT '仅能关联一份草稿的本人待发布图片',
  created_at TIMESTAMP(6) NOT NULL COMMENT '草稿图片关联时间，UTC',
  CONSTRAINT uq_draft_media UNIQUE(draft_id,media_id),
  CONSTRAINT uq_draft_media_asset UNIQUE(media_id),
  CONSTRAINT fk_draft_media_draft FOREIGN KEY(draft_id) REFERENCES post_draft(id) ON DELETE CASCADE,
  CONSTRAINT fk_draft_media_asset FOREIGN KEY(media_id) REFERENCES media_asset(id) ON DELETE CASCADE
) COMMENT='服务端私有草稿的图片引用，不属于公开动态';
CREATE INDEX ix_draft_media_draft ON draft_media(draft_id,id);
