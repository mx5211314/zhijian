package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("announcement_read")
public class AnnouncementRead {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long announcementId;
  public Long userId;
  public Long readRevision;
  public LocalDateTime readAt;
}
