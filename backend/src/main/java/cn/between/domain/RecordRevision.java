package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 单个作者的文字快照；恢复旧版会新增版本。 */
@TableName("record_revision")
public class RecordRevision {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long postId;
  public Long contributionId;
  public String targetType;
  public Long targetId;
  public Long authorId;
  public Long revision;
  public String title;
  public String body;
  public LocalDate occurredOn;
  public String timeLabel;
  public String location;
  public String linkUrl;
  public LocalDateTime changedAt;
  public String changeKind;
  public Long restoredFromId;
}
