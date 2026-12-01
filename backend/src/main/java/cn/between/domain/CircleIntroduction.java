package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("circle_introduction")
public class CircleIntroduction {
  @TableId(type = IdType.AUTO) public Long id;
  public Long circleId;
  public Long memberId;
  public String name;
  public String relationship;
  public String about;
  public String interests;
  public Boolean published;
  public Long revision;
  public LocalDateTime updatedAt;
}
