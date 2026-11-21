-- 保留原发布时间，编辑时间和修订号独立记录。
ALTER TABLE post ADD COLUMN revision BIGINT NOT NULL DEFAULT 0 COMMENT '内容修订号，编辑使用乐观锁防止覆盖';
ALTER TABLE comment_entry ADD COLUMN revision BIGINT NOT NULL DEFAULT 0 COMMENT '评论修订号，仅原作者可以编辑';
ALTER TABLE comment_entry ADD COLUMN updated_at TIMESTAMP(6) NULL COMMENT '评论最近编辑时间，未编辑为空';
ALTER TABLE contribution ADD COLUMN revision BIGINT NOT NULL DEFAULT 0 COMMENT '共同补充修订号，仅原作者可以编辑';
ALTER TABLE contribution ADD COLUMN updated_at TIMESTAMP(6) NULL COMMENT '共同补充最近编辑时间，未编辑为空';
CREATE TABLE post_draft (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '个人草稿主键',
  author_id BIGINT NOT NULL COMMENT '草稿作者，只有本人可见',
  circle_id BIGINT NULL COMMENT '准备发布到的圈子，仅自己可见时为空',
  kind VARCHAR(20) NOT NULL COMMENT '准备发布的类型：NOTE 日常、MEMORY 共同回忆',
  visibility VARCHAR(20) NOT NULL COMMENT '准备发布的范围：SELF 或 CIRCLE，草稿本身始终仅本人可见',
  title VARCHAR(100) NOT NULL DEFAULT '' COMMENT '未发布标题，允许未填写',
  body TEXT NOT NULL COMMENT '未发布正文，允许未填写',
  occurred_on DATE NULL COMMENT '事情发生日期',
  time_label VARCHAR(50) NOT NULL DEFAULT '' COMMENT '模糊时间描述',
  location VARCHAR(80) NOT NULL DEFAULT '' COMMENT '自愿填写的地点',
  link_url VARCHAR(2000) NOT NULL DEFAULT '' COMMENT '未发布的外部链接',
  media_ids VARCHAR(500) NOT NULL DEFAULT '[]' COMMENT '仅属于作者的未发布图片标识 JSON 数组',
  revision BIGINT NOT NULL DEFAULT 0 COMMENT '草稿版本，避免多个浏览器互相覆盖',
  created_at TIMESTAMP(6) NOT NULL COMMENT '草稿创建时间，UTC',
  updated_at TIMESTAMP(6) NOT NULL COMMENT '草稿最后保存时间，UTC',
  CONSTRAINT fk_draft_author FOREIGN KEY(author_id) REFERENCES app_user(id),
  CONSTRAINT fk_draft_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
  CONSTRAINT ck_draft_kind CHECK (kind IN ('NOTE','MEMORY')),
  CONSTRAINT ck_draft_visibility CHECK (visibility IN ('SELF','CIRCLE'))
) COMMENT='个人服务端草稿，不出现在圈子或其他人的动态中';
CREATE INDEX ix_draft_author ON post_draft(author_id, updated_at);
