package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 圈友自定义的年度纪念日，日期按北京时间解释。 */
@TableName("circle_anniversary")
public class CircleAnniversary {
  @TableId(type = IdType.AUTO) public Long id;
  public Long circleId;
  public Long creatorId;
  public String title;
  public String description;
  public LocalDate occurredOn;
  public Long revision;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
