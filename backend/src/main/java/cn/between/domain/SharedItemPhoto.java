package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 共享物品借还模块的私有业务记录。 */
@TableName("shared_item_photo")
public class SharedItemPhoto {
  @TableId(type = IdType.INPUT)
  public String id;
  public Long itemId;
  public Long handoverId;
  public Long uploaderId;
  public String storageKey;
  public String contentType;
  public Long fileSize;
  public Integer width;
  public Integer height;
  public Integer sortIndex;
  public LocalDateTime createdAt;
}

