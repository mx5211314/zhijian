-- 关系档案与逐项授权，不修改历史迁移。
CREATE TABLE relationship_archive (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  owner_id BIGINT NOT NULL,
  friend_name VARCHAR(80) NOT NULL,
  friend_user_id BIGINT NULL,
  first_met_on DATE NULL,
  first_met_place VARCHAR(200) NOT NULL,
  meeting_visibility VARCHAR(10) NOT NULL DEFAULT 'PRIVATE',
  revision BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_relationship_owner FOREIGN KEY (owner_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT fk_relationship_friend FOREIGN KEY (friend_user_id) REFERENCES app_user(id) ON DELETE SET NULL,
  CONSTRAINT ck_relationship_meeting CHECK (meeting_visibility IN ('PRIVATE','FRIEND'))
);
COMMENT ON TABLE relationship_archive IS '本人关系档案';
COMMENT ON COLUMN relationship_archive.id IS '档案主键';
COMMENT ON COLUMN relationship_archive.owner_id IS '拥有者账号';
COMMENT ON COLUMN relationship_archive.friend_name IS '本人填写的朋友称呼';
COMMENT ON COLUMN relationship_archive.friend_user_id IS '可选关联的圈友账号';
COMMENT ON COLUMN relationship_archive.first_met_on IS '第一次认识的日期';
COMMENT ON COLUMN relationship_archive.first_met_place IS '第一次认识的地点';
COMMENT ON COLUMN relationship_archive.meeting_visibility IS '初识信息可见范围';
COMMENT ON COLUMN relationship_archive.revision IS '档案修订号';
COMMENT ON COLUMN relationship_archive.created_at IS '创建时间 UTC';
COMMENT ON COLUMN relationship_archive.updated_at IS '修改时间 UTC';
CREATE TABLE relationship_entry (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  archive_id BIGINT NOT NULL,
  kind VARCHAR(12) NOT NULL,
  category VARCHAR(40) NOT NULL,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(3000) NOT NULL,
  occurred_on DATE NULL,
  location VARCHAR(200) NOT NULL,
  post_id BIGINT NULL,
  visibility VARCHAR(10) NOT NULL DEFAULT 'PRIVATE',
  revision BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_relationship_entry_archive FOREIGN KEY (archive_id) REFERENCES relationship_archive(id) ON DELETE CASCADE,
  CONSTRAINT fk_relationship_entry_post FOREIGN KEY (post_id) REFERENCES post(id) ON DELETE SET NULL,
  CONSTRAINT ck_relationship_entry_kind CHECK (kind IN ('EXPERIENCE','PREFERENCE')),
  CONSTRAINT ck_relationship_entry_visibility CHECK (visibility IN ('PRIVATE','FRIEND'))
);
COMMENT ON TABLE relationship_entry IS '关系档案经历及偏好';
COMMENT ON COLUMN relationship_entry.id IS '条目主键';
COMMENT ON COLUMN relationship_entry.archive_id IS '所属关系档案';
COMMENT ON COLUMN relationship_entry.kind IS '共同经历或偏好';
COMMENT ON COLUMN relationship_entry.category IS '偏好类别';
COMMENT ON COLUMN relationship_entry.title IS '条目标题';
COMMENT ON COLUMN relationship_entry.body IS '条目纯文本内容';
COMMENT ON COLUMN relationship_entry.occurred_on IS '经历发生日期';
COMMENT ON COLUMN relationship_entry.location IS '经历地点';
COMMENT ON COLUMN relationship_entry.post_id IS '关联记录主键';
COMMENT ON COLUMN relationship_entry.visibility IS '逐项可见范围';
COMMENT ON COLUMN relationship_entry.revision IS '条目修订号';
COMMENT ON COLUMN relationship_entry.created_at IS '创建时间 UTC';
COMMENT ON COLUMN relationship_entry.updated_at IS '修改时间 UTC';
CREATE INDEX ix_relationship_owner ON relationship_archive(owner_id, id);
CREATE INDEX ix_relationship_friend ON relationship_archive(friend_user_id, id);
CREATE INDEX ix_relationship_entry_archive ON relationship_entry(archive_id, id);
CREATE INDEX ix_relationship_entry_shared ON relationship_entry(archive_id, visibility, id);
