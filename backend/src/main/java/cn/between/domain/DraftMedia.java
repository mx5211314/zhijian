package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 一个待发布图片只能属于一份草稿，草稿删除时自动清理其引用。 */
@TableName("draft_media")
public class DraftMedia {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long draftId;
  public String mediaId;
  public LocalDateTime createdAt;
}
