package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("ledger_settlement")
public class LedgerSettlement {
  @TableId(type = IdType.AUTO) public Long id;
  public Long ledgerId;
  public Long fromUserId;
  public Long toUserId;
  public Long amountCents;
  public String note;
  public Long confirmedBy;
  public LocalDateTime confirmedAt;
  public String requestKey;
  public String requestHash;
  public Long reversedBy;
  public LocalDateTime reversedAt;
  public String reverseReason;
}
