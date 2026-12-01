package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 保存写入回执，不保存正文或照片，重试仍需重新鉴权。 */
@TableName("content_write_operation")
public class ContentWriteOperation {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long authorId;
  public String requestKey;
  public String operation;
  public String fingerprint;
  public Long resultId;
  public LocalDateTime createdAt;
}
