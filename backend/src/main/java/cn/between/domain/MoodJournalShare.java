package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 单篇手记对单一当前圈子的明确分享授权。 */
@TableName("mood_journal_share")
public class MoodJournalShare {

  @TableId(type = IdType.AUTO)
  public Long id;
  public Long journalId;
  public Long circleId;
  public Long authorId;
  public Boolean includeReason;
  public Boolean includeActivity;
  public Boolean includeSong;
  public Boolean includeBook;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
