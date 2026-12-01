package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("account_trusted_device")
public class AccountTrustedDevice {
  @TableId(type = IdType.INPUT) public String id;
  public Long userId;
  public String tokenHash;
  public String browserHash;
  public Long authVersion;
  public String deviceName;
  public LocalDateTime createdAt;
  public LocalDateTime expiresAt;
}
