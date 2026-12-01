package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("draft_collaboration")
public class DraftCollaboration {
  @TableId(type = IdType.AUTO) public Long id;
  public Long draftId;
  public Long authorId;
  public Long circleId;
  public LocalDateTime createdAt;
}
