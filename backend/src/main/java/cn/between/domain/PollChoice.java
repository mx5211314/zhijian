package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;

@TableName("poll_choice")
public class PollChoice {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long ballotId;
  public Long optionId;
}

