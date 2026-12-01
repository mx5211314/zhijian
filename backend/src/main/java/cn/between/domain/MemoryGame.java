package cn.between.domain;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("memory_game")
public class MemoryGame {
  @TableId(type = IdType.AUTO) public Long id;
  public Long circleId;
  public Long creatorId;
  public String kind;
  public String title;
  public String prompt;
  public LocalDateTime revealAt;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
  public LocalDateTime revealedAt;
}
