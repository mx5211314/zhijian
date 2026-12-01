package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 不包含账号凭证的成功安全操作。 */
@TableName("account_security_event")
public class AccountSecurityEvent {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long userId;
  public String kind;
  public String body;
  public String deviceName;
  public String addressHint;
  public Boolean alert;
  public LocalDateTime createdAt;
  public LocalDateTime readAt;
}
