package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 只记录谁在何时执行什么动作，不保存敏感配置或正文。 */
@TableName("admin_audit")
public class AdminAudit {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long actorId;
  public Long announcementId;
  public String action;
  public LocalDateTime createdAt;
}
