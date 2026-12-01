package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 共享物品借还模块的私有业务记录。 */
@TableName("shared_item_loan")
public class SharedItemLoan {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long itemId;
  public Long borrowerId;
  public LocalDate startsOn;
  public LocalDate dueOn;
  public String note;
  public String status;
  public Long revision;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}

