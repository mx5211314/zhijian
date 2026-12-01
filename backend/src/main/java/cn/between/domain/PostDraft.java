package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 草稿始终只属于作者，发布范围是将来发布时的意向，不授予圈子成员访问。 */
@TableName("post_draft")
public class PostDraft {
  /** 草稿提及只保存选择，不发送通知。 */
  public String mentionUserIds;

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long authorId;
  public Long circleId;
  public String kind;
  public String visibility;
  public String title;
  public String body;
  public LocalDate occurredOn;
  public String timeLabel;
  public String location;
  public String linkUrl;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
