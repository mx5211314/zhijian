package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 本人的一次登录，只保存凭证散列。 */
@TableName("account_login_device")
public class AccountLoginDevice {
  @TableId(type = IdType.INPUT)
  public String id;
  public Long userId;
  public String sessionHash;
  public String browserHash;
  public Long authVersion;
  public String deviceName;
  public String addressHint;
  public LocalDateTime signedInAt;
  public LocalDateTime lastActiveAt;
  public LocalDateTime expiresAt;
  public LocalDateTime revokedAt;
}
