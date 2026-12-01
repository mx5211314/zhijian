package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;

@TableName("poll_ballot")
public class PollBallot {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long pollId;
  public Long memberId;
  public Long revision;
  public java.time.LocalDateTime createdAt;
  public java.time.LocalDateTime updatedAt;
}

