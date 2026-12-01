package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 认领绑定成员关系，退圈后不会自动恢复。 */
@TableName("checklist_item")
public class ChecklistItem {
  @TableId(type = IdType.AUTO) public Long id;
  public Long listId;
  public Long creatorId;
  public String title;
  public String note;
  @TableField(updateStrategy = FieldStrategy.ALWAYS) public LocalDate dueOn;
  @TableField(updateStrategy = FieldStrategy.ALWAYS) public Long assigneeMemberId;
  public String status;
  @TableField(updateStrategy = FieldStrategy.ALWAYS) public LocalDateTime completedAt;
  public Long revision;
  public Boolean deleted;
  public Long memoryPostId;
  public String memoryHash;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
