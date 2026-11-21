ALTER TABLE post ADD COLUMN revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE comment_entry ADD COLUMN revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE comment_entry ADD COLUMN updated_at TIMESTAMP(6) NULL;
ALTER TABLE contribution ADD COLUMN revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE contribution ADD COLUMN updated_at TIMESTAMP(6) NULL;
COMMENT ON COLUMN post.revision IS '内容修订号，编辑使用乐观锁防止覆盖';
COMMENT ON COLUMN comment_entry.revision IS '评论修订号，仅原作者可以编辑';
COMMENT ON COLUMN comment_entry.updated_at IS '评论最近编辑时间，未编辑为空';
COMMENT ON COLUMN contribution.revision IS '共同补充修订号，仅原作者可以编辑';
COMMENT ON COLUMN contribution.updated_at IS '共同补充最近编辑时间，未编辑为空';
CREATE TABLE post_draft (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  author_id BIGINT NOT NULL,
  circle_id BIGINT NULL,
  kind VARCHAR(20) NOT NULL,
  visibility VARCHAR(20) NOT NULL,
  title VARCHAR(100) NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  occurred_on DATE NULL,
  time_label VARCHAR(50) NOT NULL DEFAULT '',
  location VARCHAR(80) NOT NULL DEFAULT '',
  link_url VARCHAR(2000) NOT NULL DEFAULT '',
  media_ids VARCHAR(500) NOT NULL DEFAULT '[]',
  revision BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_draft_author FOREIGN KEY(author_id) REFERENCES app_user(id),
  CONSTRAINT fk_draft_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
  CONSTRAINT ck_draft_kind CHECK (kind IN ('NOTE','MEMORY')),
  CONSTRAINT ck_draft_visibility CHECK (visibility IN ('SELF','CIRCLE'))
);
CREATE INDEX ix_draft_author ON post_draft(author_id, updated_at);
COMMENT ON TABLE post_draft IS '个人服务端草稿，不出现在圈子或其他人的动态中';
COMMENT ON COLUMN post_draft.id IS '个人草稿主键';
COMMENT ON COLUMN post_draft.author_id IS '草稿作者，只有本人可见';
COMMENT ON COLUMN post_draft.circle_id IS '准备发布到的圈子，仅自己可见时为空';
COMMENT ON COLUMN post_draft.kind IS '准备发布的类型：NOTE 日常、MEMORY 共同回忆';
COMMENT ON COLUMN post_draft.visibility IS '准备发布的范围，草稿本身始终仅本人可见';
COMMENT ON COLUMN post_draft.title IS '未发布标题，允许未填写';
COMMENT ON COLUMN post_draft.body IS '未发布正文，允许未填写';
COMMENT ON COLUMN post_draft.occurred_on IS '事情发生日期';
COMMENT ON COLUMN post_draft.time_label IS '模糊时间描述';
COMMENT ON COLUMN post_draft.location IS '自愿填写的地点';
COMMENT ON COLUMN post_draft.link_url IS '未发布的外部链接';
COMMENT ON COLUMN post_draft.media_ids IS '作者未发布图片标识 JSON 数组';
COMMENT ON COLUMN post_draft.revision IS '草稿版本，避免多个浏览器互相覆盖';
COMMENT ON COLUMN post_draft.created_at IS '草稿创建时间，UTC';
COMMENT ON COLUMN post_draft.updated_at IS '草稿最后保存时间，UTC';
