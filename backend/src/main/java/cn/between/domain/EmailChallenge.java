package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("account_email_challenge")
public class EmailChallenge {

  @TableId(type = IdType.INPUT)
  public String id;

  public Long userId;
  public String purpose;
  public String emailAddress;
  public String codeHash;
  public Long authVersion;
  public Integer failures;
  public LocalDateTime createdAt;
  public LocalDateTime expiresAt;
  public LocalDateTime usedAt;
}
