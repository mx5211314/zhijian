package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 只保存高熵恢复码的散列；明文仅在生成时向本人展示一次。 */
@TableName("account_recovery_code")
public class AccountRecoveryCode {

  @TableId(type = IdType.AUTO)
  public Long id;

  /** 所属账号。 */
  public Long userId;
  /** 用户标识和恢复码共同计算的 SHA-256。 */
  public String codeHash;
  public LocalDateTime createdAt;
  /** 使用后保留记录，防止并发重复使用。 */
  public LocalDateTime usedAt;
}
