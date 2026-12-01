package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 私有认证设置，不进入共享用户资料。 */
@TableName("account_auth_factor")
public class AccountAuthFactor {
  @TableId(type = IdType.INPUT) public Long userId;
  public String userHandle;
  public String totpSecret;
  public Long totpLastStep;
  public LocalDateTime totpEnabledAt;
}
