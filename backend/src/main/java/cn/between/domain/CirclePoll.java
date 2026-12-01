package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;

@TableName("circle_poll")
public class CirclePoll {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long circleId;
  public Long creatorId;
  public String question;
  public Boolean multiple;
  public java.time.LocalDateTime closesAt;
  public Boolean allowChange;
  public String resultsVisibility;
  public String requestKey;
  public String requestHash;
  public java.time.LocalDateTime createdAt;
}

