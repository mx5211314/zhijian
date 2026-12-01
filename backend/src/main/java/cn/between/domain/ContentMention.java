package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;

@TableName("content_mention")
public class ContentMention {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long postId;
  public String targetType;
  public Long activityId;
  public Long userId;
}

