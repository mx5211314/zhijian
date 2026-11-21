CREATE TABLE upload_day_usage (
  user_id BIGINT NOT NULL COMMENT '上传账号，删除图片不重置当天次数',
  usage_on DATE NOT NULL COMMENT '配额日期，按 UTC 自然日划分',
  image_count BIGINT NOT NULL DEFAULT 0 COMMENT '当天成功上传的图片张数',
  byte_count BIGINT NOT NULL DEFAULT 0 COMMENT '当天成功上传并重编码后的总字节数',
  PRIMARY KEY(user_id, usage_on),
  CONSTRAINT fk_upload_usage_user FOREIGN KEY(user_id) REFERENCES app_user(id),
  CONSTRAINT ck_upload_usage CHECK(image_count >= 0 AND byte_count >= 0)
) COMMENT='每日上传累计用量，不随图片或记录删除而重置';
