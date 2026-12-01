package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 本人拥有的朋友记忆索引；关联圈友不意味着授权。 */
@TableName("relationship_archive")
public class RelationshipArchive {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long ownerId;
  public String friendName;
  @TableField(updateStrategy = FieldStrategy.ALWAYS)
  public Long friendUserId;
  @TableField(updateStrategy = FieldStrategy.ALWAYS)
  public LocalDate firstMetOn;
  public String firstMetPlace;
  public String meetingVisibility;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
