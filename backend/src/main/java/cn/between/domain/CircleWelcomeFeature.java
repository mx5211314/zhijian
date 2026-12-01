package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;

@TableName("circle_welcome_feature")
public class CircleWelcomeFeature {
  @TableId(type = IdType.AUTO) public Long id;
  public Long circleId;
  public Long postId;
  public String note;
  public Integer positionIndex;
}
