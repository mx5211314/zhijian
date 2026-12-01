CREATE TABLE post_search_document (
  post_id BIGINT PRIMARY KEY,
  source_revision BIGINT NOT NULL,
  CONSTRAINT fk_search_document_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE
);
CREATE TABLE post_search_term (
  term VARCHAR(16) NOT NULL,
  post_id BIGINT NOT NULL,
  PRIMARY KEY(term, post_id),
  CONSTRAINT fk_search_term_post FOREIGN KEY(post_id) REFERENCES post(id) ON DELETE CASCADE
);
CREATE INDEX ix_search_term_post ON post_search_term(post_id);
COMMENT ON TABLE post_search_document IS '记录搜索索引版本，结果仍以主记录实时权限为准';
COMMENT ON COLUMN post_search_document.post_id IS '记录主键';
COMMENT ON COLUMN post_search_document.source_revision IS '已建立索引的记录版本';
COMMENT ON TABLE post_search_term IS '标题正文日期地点的本地双字符倒排索引';
COMMENT ON COLUMN post_search_term.term IS '规范化搜索双字符';
COMMENT ON COLUMN post_search_term.post_id IS '记录主键';
