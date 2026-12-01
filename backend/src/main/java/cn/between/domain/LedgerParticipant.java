package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;

@TableName("ledger_participant")
public class LedgerParticipant {
  @TableId(type = IdType.AUTO) public Long id;
  public Long ledgerId;
  public Long userId;
  public String displayName;
}
