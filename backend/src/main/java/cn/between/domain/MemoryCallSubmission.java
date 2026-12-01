package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 尚未揭晓的投稿不属于普通动态，也不产生内容通知。 */
@TableName("memory_call_submission")
public class MemoryCallSubmission {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long callId;
  public Long authorId;
  public String body;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
  public Boolean selected;
  public Long contributionId;
}
