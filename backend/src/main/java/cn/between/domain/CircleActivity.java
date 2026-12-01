package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 私密圈子的线下或线上约定，不复用通知中的互动编号。 */
@TableName("circle_activity")
public class CircleActivity {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long circleId;
  public Long creatorId;
  public String title;
  public String description;
  public LocalDateTime startsAt;
  public LocalDateTime endsAt;
  @TableField(updateStrategy = FieldStrategy.ALWAYS)
  public LocalDateTime registrationDeadline;
  public String location;
  public String status;
  public String cancelReason;
  public Long revision;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
