package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 合照说明独立保存，不覆盖原有照片 caption。 */
@TableName("photo_group_story")
public class PhotoGroupStory {

  @TableId(type = IdType.INPUT)
  public String mediaId;

  public Long postId;
  public Long contributionId;

  public String story;
  public Long revision;
  public LocalDateTime updatedAt;
}
