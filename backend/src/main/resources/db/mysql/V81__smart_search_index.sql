CREATE TABLE post_search_document (
  post_id BIGINT PRIMARY KEY COMMENT '记录主键',
  source_revision BIGINT NOT NULL COMMENT '已建立索引的记录版本',
  CONSTRAINT fk_search_document_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE
) COMMENT='记录搜索索引版本，结果仍以主记录实时权限为准';
CREATE TABLE post_search_term (
  term VARCHAR(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '规范化搜索双字符',
  post_id BIGINT NOT NULL COMMENT '记录主键',
  PRIMARY KEY(term, post_id),
  CONSTRAINT fk_search_term_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE
) COMMENT='标题正文日期地点的本地双字符倒排索引';
CREATE INDEX ix_search_term_post ON post_search_term(post_id);
