package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 报名归属于成员关系而非永久用户身份，退圈由数据库一并清除。 */
@TableName("activity_rsvp")
public class ActivityRsvp {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long activityId;
  public Long memberId;
  public String response;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
