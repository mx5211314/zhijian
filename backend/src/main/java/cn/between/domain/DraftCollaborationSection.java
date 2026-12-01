package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("draft_collaboration_section")
public class DraftCollaborationSection {
  @TableId(type = IdType.AUTO) public Long id;
  public Long collaborationId;
  public String title;
  public String body;
  public Long claimantId;
  public Long sourceAuthorId;
  public String status;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
