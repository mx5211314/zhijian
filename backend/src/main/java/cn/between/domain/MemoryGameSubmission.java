package cn.between.domain;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("memory_game_submission")
public class MemoryGameSubmission {
  @TableId(type = IdType.AUTO) public Long id;
  public Long gameId;
  public Long userId;
  public Long revision;
  public String answers;
  public Integer score;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
