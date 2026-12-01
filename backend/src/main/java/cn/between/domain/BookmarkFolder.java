package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 收藏夹只属于本人，不改变原记录访问权限。 */
@TableName("bookmark_folder")
public class BookmarkFolder {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long userId;
  public String name;
  public LocalDateTime createdAt;
}
