package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 共享物品借还模块的私有业务记录。 */
@TableName("shared_item_handover")
public class SharedItemHandover {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long loanId;
  public Long actorId;
  public String kind;
  public String note;
  public LocalDate previousDueOn;
  public LocalDate dueOn;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
}

