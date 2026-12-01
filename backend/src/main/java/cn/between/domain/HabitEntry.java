package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDate;
import java.time.LocalDateTime;

@TableName("habit_entry")
public class HabitEntry {
  @TableId(type = IdType.AUTO) public Long id;
  public Long habitId;
  public Long userId;
  public LocalDate entryDate;
  public String content;
  public String visibility;
  public Boolean skipped;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
