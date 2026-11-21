CREATE TABLE upload_day_usage (
  user_id BIGINT NOT NULL,
  usage_on DATE NOT NULL,
  image_count BIGINT NOT NULL DEFAULT 0,
  byte_count BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id, usage_on),
  CONSTRAINT fk_upload_usage_user FOREIGN KEY(user_id) REFERENCES app_user(id),
  CONSTRAINT ck_upload_usage CHECK(image_count >= 0 AND byte_count >= 0)
);
COMMENT ON TABLE upload_day_usage IS '每日上传累计用量，不随图片或记录删除而重置';
COMMENT ON COLUMN upload_day_usage.user_id IS '上传账号，删除图片不重置当天次数';
COMMENT ON COLUMN upload_day_usage.usage_on IS '配额日期，按 UTC 自然日划分';
COMMENT ON COLUMN upload_day_usage.image_count IS '当天成功上传的图片张数';
COMMENT ON COLUMN upload_day_usage.byte_count IS '当天成功上传并重编码后的总字节数';
