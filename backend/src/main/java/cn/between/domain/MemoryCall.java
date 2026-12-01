package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 圈内征集与揭晓状态，时间均存 UTC。 */
@TableName("memory_call")
public class MemoryCall {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long circleId;
  public Long organizerId;
  public String title;
  public String prompt;
  public LocalDateTime deadline;
  public String revealMode;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime closedAt;
  public LocalDateTime revealedAt;
  public Long resultPostId;
}
