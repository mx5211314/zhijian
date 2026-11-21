CREATE TABLE post_publication (
  post_id BIGINT PRIMARY KEY,
  token VARCHAR(36) NOT NULL,
  revision BIGINT NOT NULL,
  include_time BOOLEAN NOT NULL DEFAULT FALSE,
  include_location BOOLEAN NOT NULL DEFAULT FALSE,
  include_link BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT uq_publication_token UNIQUE(token),
  CONSTRAINT fk_publication_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE
);
ALTER TABLE content_report ALTER COLUMN circle_id DROP NOT NULL;
ALTER TABLE content_report ADD COLUMN public_token VARCHAR(36) NULL;
ALTER TABLE content_report ADD CONSTRAINT ck_report_source CHECK (
  (public_token IS NULL AND circle_id IS NOT NULL) OR
  (public_token IS NOT NULL AND circle_id IS NULL AND target_type = 'POST')
);
COMMENT ON TABLE post_publication IS '指定版本的主动公开分享授权，原隐私范围保持不变';
COMMENT ON COLUMN post_publication.post_id IS '作者主动确认公开的主记录主键';
COMMENT ON COLUMN post_publication.token IS '随机公开令牌，撤回后重新分享必须更换';
COMMENT ON COLUMN post_publication.revision IS '作者预览并确认的主记录版本';
COMMENT ON COLUMN post_publication.include_time IS '是否公开发生日期和模糊时间描述';
COMMENT ON COLUMN post_publication.include_location IS '是否公开作者填写的地点';
COMMENT ON COLUMN post_publication.include_link IS '是否公开作者填写的外部链接';
COMMENT ON COLUMN post_publication.published_at IS '明确确认分享的时间，UTC';
COMMENT ON COLUMN content_report.circle_id IS '私密举报的原圈子，公开举报为空且不授予圈内权限';
COMMENT ON COLUMN content_report.public_token IS '公开举报的原分享令牌，撤回后不再提供原文';
