package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 独立全站公告，不复用私密圈子内容。 */
@TableName("site_announcement")
public class SiteAnnouncement {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long creatorId;
  public Long updatedBy;
  public String title;
  public String summary;
  public String body;
  @TableField(updateStrategy = FieldStrategy.ALWAYS)
  public Long helpArticleId;
  public String kind;
  public String status;
  public LocalDate occurredOn;
  public LocalDateTime publishedAt;
  public Long revision;
  public Boolean historical;
  public String sourceKey;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
