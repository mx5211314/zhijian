package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 用户收藏的记录，收藏不授予额外查看权限。 */
@TableName("bookmark")
public class Bookmark {

  @TableId(type = IdType.AUTO)
  /** 收藏关系主键。 */
  public Long id;

  /** 收藏者用户主键。 */
  public Long userId;
  /** 被收藏的记录主键，与用户组成唯一关系。 */
  public Long postId;
  /** 空值表示默认收藏。 */
  public Long folderId;
  /** 收藏时间，UTC。 */
  public LocalDateTime createdAt;
}
