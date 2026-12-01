package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 共享物品借还模块的私有业务记录。 */
@TableName("shared_item_notice")
public class SharedItemNotice {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long loanId;
  public Long recipientId;
  public String kind;
  public String eventKey;
  public LocalDate dueOn;
  public LocalDateTime readAt;
  public LocalDateTime createdAt;
}

