package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 共享物品借还模块的私有业务记录。 */
@TableName("shared_item")
public class SharedItem {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long circleId;
  public Long ownerId;
  public Long custodianId;
  public String name;
  public String description;
  public Long revision;
  public Boolean deleted;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}

