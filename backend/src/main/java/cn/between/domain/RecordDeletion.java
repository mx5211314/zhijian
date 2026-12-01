package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 删除来源和恢复期限独立保存，不能用普通编辑清除。 */
@TableName("record_deletion")
public class RecordDeletion {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long postId;
  public Long contributionId;
  public String targetType;
  public Long targetId;
  public Long authorId;
  public Long deletedBy;
  public String reason;
  public LocalDateTime deletedAt;
  public LocalDateTime purgeAfter;
}
