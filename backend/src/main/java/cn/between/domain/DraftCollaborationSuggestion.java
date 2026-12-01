package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("draft_collaboration_suggestion")
public class DraftCollaborationSuggestion {
  @TableId(type = IdType.AUTO) public Long id;
  public Long collaborationId;
  public Long sectionId;
  public Long authorId;
  public String proposedBody;
  public String note;
  public Long baseSectionRevision;
  public String status;
  public Long revision;
  public LocalDateTime decidedAt;
  public LocalDateTime stagedAt;
  public LocalDateTime createdAt;
}
