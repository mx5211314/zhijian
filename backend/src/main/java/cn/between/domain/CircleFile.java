package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("circle_file")
public class CircleFile {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long circleId;
  public Long creatorId;
  public String title;
  public String category;
  public String description;

  @TableField(updateStrategy = FieldStrategy.ALWAYS)
  public Long postId;

  @TableField(updateStrategy = FieldStrategy.ALWAYS)
  public Long activityId;

  public Integer currentVersion;
  public Long revision;
  public Boolean deleted;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
