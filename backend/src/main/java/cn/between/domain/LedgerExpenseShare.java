package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;

@TableName("ledger_expense_share")
public class LedgerExpenseShare {
  @TableId(type = IdType.AUTO) public Long id;
  public Long ledgerId;
  public Long expenseId;
  public Long userId;
  public Long amountCents;
}
