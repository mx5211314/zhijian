package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;

@TableName("poll_option")
public class PollOption {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long pollId;
  public String label;
  public Integer position;
}

