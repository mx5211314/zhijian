package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

@TableName("ledger_expense")
public class LedgerExpense {
  @TableId(type = IdType.AUTO) public Long id;
  public Long ledgerId;
  public String purpose;
  public Long amountCents;
  public Long payerId;
  public Long recordedBy;
  public LocalDate occurredOn;
  public String splitMode;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
  public Long voidedBy;
  public LocalDateTime voidedAt;
  public String voidReason;
}
