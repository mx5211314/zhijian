package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 仅作者可读的逐日情绪手记。 */
@TableName("mood_journal")
public class MoodJournal {

  @TableId(type = IdType.AUTO)
  public Long id;
  public Long userId;
  public LocalDate entryDate;
  public String mood;
  public String reason;
  public String activity;
  public String song;
  public String book;
  @TableField(updateStrategy = FieldStrategy.ALWAYS)
  public Long storyPostId;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
