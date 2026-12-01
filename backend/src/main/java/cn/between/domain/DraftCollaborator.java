package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("draft_collaborator")
public class DraftCollaborator {
  @TableId(type = IdType.AUTO) public Long id;
  public Long collaborationId;
  public Long userId;
  public LocalDateTime invitedAt;
}
