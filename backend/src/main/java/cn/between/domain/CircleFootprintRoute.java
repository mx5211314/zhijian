package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("circle_footprint_route")
public class CircleFootprintRoute {
  @TableId(type = IdType.AUTO) public Long id;
  public Long circleId;
  public Long creatorId;
  public String title;
  public String description;
  public Long revision;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
