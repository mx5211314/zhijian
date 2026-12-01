-- 关系档案与逐项授权，不修改历史迁移。
CREATE TABLE relationship_archive (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '档案主键',
  owner_id BIGINT NOT NULL COMMENT '拥有者账号',
  friend_name VARCHAR(80) NOT NULL COMMENT '本人填写的朋友称呼',
  friend_user_id BIGINT NULL COMMENT '可选关联的圈友账号',
  first_met_on DATE NULL COMMENT '第一次认识的日期',
  first_met_place VARCHAR(200) NOT NULL COMMENT '第一次认识的地点',
  meeting_visibility VARCHAR(10) NOT NULL DEFAULT 'PRIVATE' COMMENT '初识信息可见范围',
  revision BIGINT NOT NULL DEFAULT 0 COMMENT '档案修订号',
  created_at DATETIME(6) NOT NULL COMMENT '创建时间 UTC',
  updated_at DATETIME(6) NOT NULL COMMENT '修改时间 UTC',
  CONSTRAINT fk_relationship_owner FOREIGN KEY (owner_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT fk_relationship_friend FOREIGN KEY (friend_user_id) REFERENCES app_user(id) ON DELETE SET NULL,
  CONSTRAINT ck_relationship_meeting CHECK (meeting_visibility IN ('PRIVATE','FRIEND'))
) COMMENT='本人关系档案';
CREATE TABLE relationship_entry (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '条目主键',
  archive_id BIGINT NOT NULL COMMENT '所属关系档案',
  kind VARCHAR(12) NOT NULL COMMENT '共同经历或偏好',
  category VARCHAR(40) NOT NULL COMMENT '偏好类别',
  title VARCHAR(120) NOT NULL COMMENT '条目标题',
  body VARCHAR(3000) NOT NULL COMMENT '条目纯文本内容',
  occurred_on DATE NULL COMMENT '经历发生日期',
  location VARCHAR(200) NOT NULL COMMENT '经历地点',
  post_id BIGINT NULL COMMENT '关联记录主键',
  visibility VARCHAR(10) NOT NULL DEFAULT 'PRIVATE' COMMENT '逐项可见范围',
  revision BIGINT NOT NULL DEFAULT 0 COMMENT '条目修订号',
  created_at DATETIME(6) NOT NULL COMMENT '创建时间 UTC',
  updated_at DATETIME(6) NOT NULL COMMENT '修改时间 UTC',
  CONSTRAINT fk_relationship_entry_archive FOREIGN KEY (archive_id) REFERENCES relationship_archive(id) ON DELETE CASCADE,
  CONSTRAINT fk_relationship_entry_post FOREIGN KEY (post_id) REFERENCES post(id) ON DELETE SET NULL,
  CONSTRAINT ck_relationship_entry_kind CHECK (kind IN ('EXPERIENCE','PREFERENCE')),
  CONSTRAINT ck_relationship_entry_visibility CHECK (visibility IN ('PRIVATE','FRIEND'))
) COMMENT='关系档案经历及偏好';
CREATE INDEX ix_relationship_owner ON relationship_archive(owner_id, id);
CREATE INDEX ix_relationship_friend ON relationship_archive(friend_user_id, id);
CREATE INDEX ix_relationship_entry_archive ON relationship_entry(archive_id, id);
CREATE INDEX ix_relationship_entry_shared ON relationship_entry(archive_id, visibility, id);
