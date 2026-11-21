CREATE TABLE post_publication (
  post_id BIGINT PRIMARY KEY COMMENT '作者主动确认公开的主记录主键',
  token VARCHAR(36) NOT NULL COMMENT '随机公开令牌，撤回后重新分享必须更换',
  revision BIGINT NOT NULL COMMENT '作者预览并确认的主记录版本',
  include_time BOOLEAN NOT NULL DEFAULT FALSE COMMENT '是否公开发生日期和模糊时间描述',
  include_location BOOLEAN NOT NULL DEFAULT FALSE COMMENT '是否公开作者填写的地点',
  include_link BOOLEAN NOT NULL DEFAULT FALSE COMMENT '是否公开作者填写的外部链接',
  published_at TIMESTAMP(6) NOT NULL COMMENT '明确确认分享的时间，UTC',
  CONSTRAINT uq_publication_token UNIQUE(token),
  CONSTRAINT fk_publication_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE
) COMMENT='指定版本的主动公开分享授权，原隐私范围保持不变';

ALTER TABLE content_report MODIFY COLUMN circle_id BIGINT NULL COMMENT '私密举报的原圈子，公开举报为空且不授予圈内权限';
ALTER TABLE content_report ADD COLUMN public_token VARCHAR(36) NULL COMMENT '公开举报的原分享令牌，撤回后不再提供原文';
ALTER TABLE content_report ADD CONSTRAINT ck_report_source CHECK (
  (public_token IS NULL AND circle_id IS NOT NULL) OR
  (public_token IS NOT NULL AND circle_id IS NULL AND target_type = 'POST')
);
