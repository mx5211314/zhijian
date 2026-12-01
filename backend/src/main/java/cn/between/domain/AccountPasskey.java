package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("account_passkey")
public class AccountPasskey {
  @TableId(type = IdType.INPUT) public String id;
  public Long userId;
  public String credentialHash;
  public String credentialId;
  public String publicKeyCose;
  public Long signatureCount;
  public String name;
  public LocalDateTime createdAt;
  public LocalDateTime lastUsedAt;
}
