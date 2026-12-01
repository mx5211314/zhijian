package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDate;
import java.time.LocalDateTime;

@TableName("common_habit")
public class CommonHabit {
  @TableId(type = IdType.AUTO) public Long id;
  public Long circleId;
  public Long creatorId;
  public String kind;
  public String title;
  public String prompt;
  public String visibility;
  public LocalDate startDate;
  public LocalDate endDate;
  public String autoKey;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime finishedAt;
}
