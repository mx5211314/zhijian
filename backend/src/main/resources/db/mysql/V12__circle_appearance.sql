ALTER TABLE circle
  ADD COLUMN cover_media_id VARCHAR(36) NULL COMMENT '自定义封面图片标识，仅当前圈子成员可读',
  ADD COLUMN cover_position INT NOT NULL DEFAULT 50 COMMENT '封面垂直焦点，0 至 100',
  ADD COLUMN theme VARCHAR(20) NOT NULL DEFAULT 'forest' COMMENT '圈子主题 forest sea sunset dusk',
  ADD CONSTRAINT ck_circle_cover_position CHECK (cover_position BETWEEN 0 AND 100);
ALTER TABLE media_asset ADD COLUMN cover_circle_id BIGINT NULL COMMENT '归属封面圈子，不作为帖子或草稿图片复用';
ALTER TABLE media_asset ADD CONSTRAINT fk_media_cover_circle FOREIGN KEY (cover_circle_id) REFERENCES circle(id);
CREATE INDEX ix_media_cover_circle ON media_asset(cover_circle_id);
