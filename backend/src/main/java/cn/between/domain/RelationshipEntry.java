package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 偏好与共同经历逐条设置可见范围。 */
@TableName("relationship_entry")
public class RelationshipEntry {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long archiveId;
  public String kind;
  public String category;
  public String title;
  public String body;
  @TableField(updateStrategy = FieldStrategy.ALWAYS)
  public LocalDate occurredOn;
  public String location;
  @TableField(updateStrategy = FieldStrategy.ALWAYS)
  public Long postId;
  public String visibility;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
