package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("circle_welcome")
public class CircleWelcome {
  @TableId(type = IdType.INPUT) public Long circleId;
  public String title;
  public String introduction;
  public String relationships;
  public String conventions;
  public Long revision;
  public LocalDateTime updatedAt;
}
